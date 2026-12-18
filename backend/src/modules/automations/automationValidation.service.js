import { RESERVED_KEYWORDS } from './automationTemplates.js';

/**
 * Complete Workflow & Meta Policy Validation for Automation Publishing
 */
export function validateAutomationConfig(config = {}) {
  const checks = [];
  const triggers = config.triggers || { keywords: [], campaignButtons: [] };
  const steps = Array.isArray(config.steps) ? config.steps : [];
  const fallback = config.fallback || {};

  const keywords = Array.isArray(triggers.keywords) ? triggers.keywords : [];
  const campaignButtons = Array.isArray(triggers.campaignButtons) ? triggers.campaignButtons : [];

  // 1. Trigger check
  if (keywords.length === 0 && campaignButtons.length === 0) {
    checks.push({
      key: 'triggers',
      label: 'At least one trigger configured',
      status: 'error',
      message: 'Add at least one keyword or campaign button trigger in "How It Starts".'
    });
  } else {
    checks.push({
      key: 'triggers',
      label: 'At least one trigger configured',
      status: 'pass',
      message: `${keywords.length} keyword(s) and ${campaignButtons.length} campaign button(s) configured.`
    });
  }

  // 2. Unique & non-reserved keywords
  const upperKws = keywords.map(k => String(k || '').trim().toUpperCase()).filter(Boolean);
  const dupKws = upperKws.filter((k, idx) => upperKws.indexOf(k) !== idx);
  const reservedUsed = upperKws.filter(k => RESERVED_KEYWORDS.includes(k));
  if (dupKws.length > 0 || reservedUsed.length > 0) {
    checks.push({
      key: 'keywords',
      label: 'Keywords are unique and compliant',
      status: 'error',
      message: reservedUsed.length > 0
        ? `Reserved opt-out keyword(s) cannot be used: ${reservedUsed.join(', ')}`
        : `Duplicate keywords found: ${dupKws.join(', ')}`
    });
  } else {
    checks.push({
      key: 'keywords',
      label: 'Keywords are unique and compliant',
      status: 'pass',
      message: 'All keywords are unique and comply with STOP/opt-out rules.'
    });
  }

  // 3. Steps existence & required messages
  if (steps.length === 0) {
    checks.push({
      key: 'steps',
      label: 'Required message steps configured',
      status: 'error',
      message: 'Add at least one message step in the Messages builder.'
    });
    return { valid: false, checks };
  }

  const stepIds = new Set(steps.map(s => s.id));
  let missingMessageErr = null;
  let metaLimitErr = null;
  let buttonActionErr = null;
  let brokenRefErr = null;

  for (const step of steps) {
    if (!step.message || !String(step.message).trim()) {
      missingMessageErr = `Step "${step.name || step.id}" is missing message content.`;
    }
    if (String(step.message || '').length > 4096) {
      metaLimitErr = `Step "${step.name || step.id}" exceeds WhatsApp 4096 character limit.`;
    }
    if (step.nextAction === 'go_to_step' && step.nextStepId && !stepIds.has(step.nextStepId)) {
      brokenRefErr = `Step "${step.name}" points to a non-existent step (${step.nextStepId}).`;
    }
    if (step.nextAction === 'go_to_step' && step.nextStepId === step.id) {
      brokenRefErr = `Step "${step.name}" creates a self-loop.`;
    }

    const buttons = Array.isArray(step.buttons) ? step.buttons : [];
    if (['interactive_buttons', 'product_library'].includes(step.type) && buttons.length > 3) {
      metaLimitErr = `Step "${step.name}" has ${buttons.length} buttons; WhatsApp allows max 3 quick-reply buttons.`;
    }
    for (const btn of buttons) {
      if (!btn.title || !String(btn.title).trim()) {
        buttonActionErr = `A button in "${step.name}" is missing a title.`;
      }
      if (String(btn.title || '').length > 20) {
        metaLimitErr = `Button "${btn.title}" in "${step.name}" exceeds WhatsApp 20-character limit.`;
      }
      if (!btn.nextAction) {
        buttonActionErr = `Button "${btn.title}" in "${step.name}" has no configured next action.`;
      }
      if (btn.nextAction === 'go_to_step' && (!btn.nextStepId || !stepIds.has(btn.nextStepId))) {
        brokenRefErr = `Button "${btn.title}" in "${step.name}" references an invalid step.`;
      }
    }
  }

  checks.push({
    key: 'required_messages',
    label: 'Required message fields completed',
    status: missingMessageErr ? 'error' : 'pass',
    message: missingMessageErr || 'All steps have valid message content.'
  });

  checks.push({
    key: 'whatsapp_limits',
    label: 'Messages follow WhatsApp Cloud API limits',
    status: metaLimitErr ? 'error' : 'pass',
    message: metaLimitErr || 'Character and button limits comply with Meta WhatsApp policies.'
  });

  checks.push({
    key: 'button_actions',
    label: 'Every button has a valid action',
    status: buttonActionErr ? 'error' : 'pass',
    message: buttonActionErr || 'All interactive buttons have valid actions.'
  });

  checks.push({
    key: 'step_references',
    label: 'No broken step references or self-loops',
    status: brokenRefErr ? 'error' : 'pass',
    message: brokenRefErr || 'All step transitions are valid.'
  });

  // 4. Reachability BFS from step[0]
  const reachable = new Set();
  const queue = [steps[0].id];
  while (queue.length > 0) {
    const currId = queue.shift();
    if (reachable.has(currId)) continue;
    reachable.add(currId);
    const currIdx = steps.findIndex(s => s.id === currId);
    if (currIdx === -1) continue;
    const curr = steps[currIdx];
    if (curr.nextAction === 'next_step' && steps[currIdx + 1]) {
      queue.push(steps[currIdx + 1].id);
    } else if (curr.nextAction === 'go_to_step' && curr.nextStepId) {
      queue.push(curr.nextStepId);
    }
    for (const btn of curr.buttons || []) {
      if (btn.nextAction === 'go_to_step' && btn.nextStepId) {
        queue.push(btn.nextStepId);
      } else if (btn.nextAction === 'next_step' && steps[currIdx + 1]) {
        queue.push(steps[currIdx + 1].id);
      }
    }
  }
  const unreachableSteps = steps.filter(s => !reachable.has(s.id));
  checks.push({
    key: 'reachability',
    label: 'Every step is reachable',
    status: unreachableSteps.length > 0 ? 'warn' : 'pass',
    message: unreachableSteps.length > 0
      ? `${unreachableSteps.length} step(s) are not reachable from Step 1: ${unreachableSteps.map(s => s.name).join(', ')}`
      : 'All steps are reachable from the starting message.'
  });

  // 5. Fallback & callback configuration
  const hasFallback = Boolean(fallback.fallbackQuestion && fallback.yesButtonText && fallback.noButtonText);
  checks.push({
    key: 'fallback',
    label: 'Fallback & callback messages configured',
    status: hasFallback ? 'pass' : 'warn',
    message: hasFallback
      ? 'Fallback question and Yes/No callback responses are configured.'
      : 'Optional fallback/callback prompts are incomplete.'
  });

  const hasErrors = checks.some(c => c.status === 'error');
  return { valid: !hasErrors, checks };
}

export default {
  validateAutomationConfig
};
