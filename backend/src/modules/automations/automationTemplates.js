/**
 * Predefined WhatsApp Automation Templates & Defaults
 */

export const RESERVED_KEYWORDS = ['STOP', 'UNSUBSCRIBE', 'STOPALL', 'CANCEL', 'OPTOUT', 'OPT OUT', 'END', 'QUIT'];

export const DEFAULT_FALLBACK_CONFIG = {
  askCallbackOnUnexpected: true,
  askAfterLastMessage: true,
  lineBeforeQuestion: '',
  fallbackQuestion: 'Call back needed?',
  yesButtonText: 'Yes, call me',
  noButtonText: 'No, thanks',
  messageAfterYes: 'Thank you! Our team will call you shortly.',
  messageAfterNo: "No problem. Let's continue.",
  unexpectedReplyLimit: 2,
  handoverMessage: "I'm connecting you with our team right now. Someone will reply shortly.",
  assignToType: 'unassigned', // 'unassigned' | 'agent'
  assignToUserId: null
};

export const STARTING_TEMPLATES = {
  blank: {
    key: 'blank',
    name: 'Blank',
    description: 'One welcome message; build the rest yourself.',
    icon: 'bi-file-earmark-plus',
    defaultKeywords: ['hi'],
    steps: [
      {
        id: 'step_1',
        name: 'Welcome Message',
        type: 'text',
        message: 'Hi {{name}}! 👋 Thanks for messaging us. How can we help you today?',
        nextAction: 'end',
        nextStepId: null,
        buttons: []
      }
    ]
  },
  product_enquiry: {
    key: 'product_enquiry',
    name: 'Product Enquiry',
    description: 'Ask what the customer is interested in, explain the product, and offer a callback.',
    icon: 'bi-bag-check',
    defaultKeywords: ['product', 'price', 'enquiry'],
    steps: [
      {
        id: 'step_1',
        name: 'Ask Product Interest',
        type: 'interactive_buttons',
        message: 'Hi {{name}}! 👋 What are you looking for today?',
        nextAction: 'next_step',
        nextStepId: 'step_2',
        buttons: [
          { id: 'btn_pricing', title: 'Pricing & Plans', nextAction: 'go_to_step', nextStepId: 'step_2' },
          { id: 'btn_demo', title: 'Product Details', nextAction: 'go_to_step', nextStepId: 'step_2' },
          { id: 'btn_callback', title: 'Request Callback', nextAction: 'request_callback', nextStepId: null }
        ]
      },
      {
        id: 'step_2',
        name: 'Explain Product & Offer Callback',
        type: 'interactive_buttons',
        message: 'We offer tailored solutions with instant setup and dedicated support. Would you like a quick callback from our specialist?',
        nextAction: 'end',
        nextStepId: null,
        buttons: [
          { id: 'btn_yes_cb', title: 'Yes, call me', nextAction: 'request_callback', nextStepId: null },
          { id: 'btn_no_cb', title: 'No, thanks', nextAction: 'end', nextStepId: null }
        ]
      }
    ]
  },
  product_catalogue: {
    key: 'product_catalogue',
    name: 'Product Catalogue + Call Back',
    description: 'Show products from Product Library, let customers explore, and collect callbacks.',
    icon: 'bi-grid-3x3-gap',
    defaultKeywords: ['catalogue', 'catalog', 'shop'],
    steps: [
      {
        id: 'step_1',
        name: 'Show Product Catalogue',
        type: 'product_library',
        message: 'Hi {{name}}! 🛍️ Here are our featured products. Reply with a product or tap below to request a callback.',
        nextAction: 'next_step',
        nextStepId: 'step_2',
        buttons: [
          { id: 'btn_order_cb', title: 'Request Callback', nextAction: 'request_callback', nextStepId: null },
          { id: 'btn_talk_team', title: 'Talk to Team', nextAction: 'handoff', nextStepId: null }
        ]
      },
      {
        id: 'step_2',
        name: 'Callback Confirmation',
        type: 'text',
        message: 'Thank you! Let us know if you need any more details.',
        nextAction: 'end',
        nextStepId: null,
        buttons: []
      }
    ]
  },
  lead_qualification: {
    key: 'lead_qualification',
    name: 'Lead Qualification',
    description: 'Collect customer name, city and requirement, create a lead and pass to the team.',
    icon: 'bi-person-check',
    defaultKeywords: ['quote', 'demo', 'interested'],
    steps: [
      {
        id: 'step_1',
        name: 'Ask Customer Name',
        type: 'question',
        variableName: 'name',
        message: 'Hi! 👋 May I know your full name?',
        nextAction: 'next_step',
        nextStepId: 'step_2',
        buttons: []
      },
      {
        id: 'step_2',
        name: 'Ask City',
        type: 'question',
        variableName: 'city',
        message: 'Thanks {{name}}! Which city are you from?',
        nextAction: 'next_step',
        nextStepId: 'step_3',
        buttons: []
      },
      {
        id: 'step_3',
        name: 'Ask Requirement & Create Lead',
        type: 'question',
        variableName: 'requirement',
        message: 'Got it ({{city}}). Briefly tell us your requirement so our team can assist you.',
        nextAction: 'create_lead',
        nextStepId: null,
        buttons: []
      }
    ]
  },
  feedback_survey: {
    key: 'feedback_survey',
    name: 'Feedback Survey',
    description: 'Ask customers for ratings and offer callbacks for unhappy customers.',
    icon: 'bi-star',
    defaultKeywords: ['feedback', 'review'],
    steps: [
      {
        id: 'step_1',
        name: 'Ask Rating',
        type: 'interactive_buttons',
        message: 'Hi {{name}}! ⭐ How was your experience with us?',
        nextAction: 'end',
        nextStepId: null,
        buttons: [
          { id: 'rate_great', title: 'Great! ⭐⭐⭐⭐⭐', nextAction: 'go_to_step', nextStepId: 'step_2' },
          { id: 'rate_okay', title: 'Okay 🙂', nextAction: 'go_to_step', nextStepId: 'step_2' },
          { id: 'rate_bad', title: 'Needs Improvement', nextAction: 'request_callback', nextStepId: null }
        ]
      },
      {
        id: 'step_2',
        name: 'Thank You',
        type: 'text',
        message: 'Thank you for your valuable feedback! 🙏',
        nextAction: 'end',
        nextStepId: null,
        buttons: []
      }
    ]
  },
  support_menu: {
    key: 'support_menu',
    name: 'Support Menu',
    description: 'Provide opening hours, location, contact information and human support options.',
    icon: 'bi-life-preserver',
    defaultKeywords: ['help', 'menu', 'support'],
    steps: [
      {
        id: 'step_1',
        name: 'Main Support Menu',
        type: 'interactive_buttons',
        message: 'Hi {{name}}! 👋 How can we support you today?',
        nextAction: 'end',
        nextStepId: null,
        buttons: [
          { id: 'sup_hours', title: 'Hours & Location', nextAction: 'go_to_step', nextStepId: 'step_2' },
          { id: 'sup_cb', title: 'Request Callback', nextAction: 'request_callback', nextStepId: null },
          { id: 'sup_human', title: 'Human Support', nextAction: 'handoff', nextStepId: null }
        ]
      },
      {
        id: 'step_2',
        name: 'Hours & Contact Info',
        type: 'text',
        message: '🕒 We are open Mon–Sat, 10:00 AM – 7:00 PM IST. Reply anytime or request a callback!',
        nextAction: 'end',
        nextStepId: null,
        buttons: []
      }
    ]
  }
};

export function buildInitialConfig(templateType = 'blank') {
  const tpl = STARTING_TEMPLATES[templateType] || STARTING_TEMPLATES.blank;
  return {
    triggers: {
      keywords: [...tpl.defaultKeywords],
      campaignButtons: []
    },
    steps: JSON.parse(JSON.stringify(tpl.steps)),
    fallback: { ...DEFAULT_FALLBACK_CONFIG }
  };
}

export default {
  RESERVED_KEYWORDS,
  DEFAULT_FALLBACK_CONFIG,
  STARTING_TEMPLATES,
  buildInitialConfig
};
