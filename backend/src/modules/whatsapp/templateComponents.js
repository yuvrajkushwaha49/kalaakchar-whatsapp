// Builds the Meta "components" payload for a template message. Inbox and
// campaigns both use this, so the same template is sent the same way.

const MEDIA_FORMATS = ['IMAGE', 'VIDEO', 'DOCUMENT'];

export function parseJson(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== 'string') return value;
  return JSON.parse(value || 'null') ?? fallback;
}

const findComponent = (comps, type) => comps.find(c => (c.type || '').toUpperCase() === type);

/** IMAGE, VIDEO or DOCUMENT when the template has a media header, else null. */
export function getHeaderMediaFormat(template) {
  const header = findComponent(parseJson(template?.components, []), 'HEADER');
  const format = String(header?.format || '').toUpperCase();
  return MEDIA_FORMATS.includes(format) ? format : null;
}

/** Explains what is missing when a media template has no header file, else null. */
export function getMissingHeaderMediaMessage(template, variableMappings) {
  const format = getHeaderMediaFormat(template);
  if (!format || variableMappings?.__header_media_url) return null;
  return `Template "${template.name}" needs a header ${format}. Please select or upload the ${format} before sending.`;
}

export function buildTemplateComponents({
  template,
  templateName = template?.name,
  variableMappings = {},
  defaultName = 'Customer',
  components = [],
  allowUndeclaredVariables = false
}) {
  const vars = variableMappings || {};
  const comps = parseJson(template?.components, []);
  const bodyText = findComponent(comps, 'BODY')?.text || '';
  const placeholders = Array.from(new Set((bodyText.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || []).map(p => p.replace(/[{}]/g, ''))));
  if (placeholders.length === 0 && templateName === 'welcome_msg') {
    placeholders.push('customer_name');
  }

  const result = [];

  const mediaUrl = vars.__header_media_url;
  const mediaFormat = getHeaderMediaFormat(template) || String(vars.__header_media_type || '').toUpperCase();
  if (mediaUrl && MEDIA_FORMATS.includes(mediaFormat)) {
    const type = mediaFormat.toLowerCase();
    const media = { link: mediaUrl };
    if (type === 'document' && vars.__header_media_filename) {
      media.filename = vars.__header_media_filename;
    }
    result.push({ type: 'header', parameters: [{ type, [type]: media }] });
  }

  if (components?.length > 0) {
    result.push(...components);
  } else if (placeholders.length > 0) {
    result.push({
      type: 'body',
      parameters: placeholders.map((ph, idx) => {
        const param = {
          type: 'text',
          text: String(vars[ph] || vars[String(idx + 1)] || vars[`var_${idx + 1}`] || defaultName || '')
        };
        if (template?.parameter_format === 'NAMED' || isNaN(Number(ph)) || ph === 'customer_name') {
          param.parameter_name = ph;
        }
        return param;
      })
    });
  } else if (allowUndeclaredVariables) {
    const keys = Object.keys(vars).filter(k => !k.startsWith('__'));
    if (keys.length > 0) {
      result.push({
        type: 'body',
        parameters: keys.map(key => {
          const param = { type: 'text', text: String(vars[key] || '') };
          if (isNaN(Number(key))) param.parameter_name = key;
          return param;
        })
      });
    }
  }

  // Dynamic URL buttons need a parameter too (prevents Meta #131008 error)
  if (!result.some(c => (c.type || '').toLowerCase() === 'button')) {
    const buttons = findComponent(comps, 'BUTTONS')?.buttons;
    (Array.isArray(buttons) ? buttons : []).forEach((btn, idx) => {
      if ((btn?.type || '').toUpperCase() !== 'URL' || typeof btn.url !== 'string') return;
      const match = btn.url.match(/\{\{([a-zA-Z0-9_]+)\}\}/);
      if (!match) return;
      let fallbackSuffix = 'info';
      if (Array.isArray(btn.example) && btn.example[0]) {
        const prefix = btn.url.split('{{')[0];
        const ex = String(btn.example[0]);
        fallbackSuffix = prefix && ex.startsWith(prefix) ? ex.slice(prefix.length) : ex;
      }
      result.push({
        type: 'button',
        sub_type: 'url',
        index: String(idx),
        parameters: [{
          type: 'text',
          text: String(vars[`button_${idx}`] || vars[`url_${idx}`] || vars.url || vars[match[1]] || fallbackSuffix || 'info')
        }]
      });
    });
  }

  return result;
}
