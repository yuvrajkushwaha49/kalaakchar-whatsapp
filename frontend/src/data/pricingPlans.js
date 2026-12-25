export const PRAGATI_PRICING_PLANS = [
  {
    id: 1,
    slug: 'free',
    name: 'Free Forever',
    badge: 'FREE',
    subtitle: 'WhatsApp API FREE for life',
    monthlyPrice: 0,
    priceLabel: '₹0',
    periodLabel: 'Forever',
    billingNote: 'No card required',
    ctaLabel: 'Start for FREE',
    isPopular: false,
    showRatesBox: false,
    featuresHeading: 'WHAT YOU GET',
    features: [
      'Free WhatsApp Business API',
      'Free WhatsApp Blue Tick Application',
      'Run Meta Ads with 1,000 FREE Ad Credits',
      '₹50 Free Conversation Credits',
      '1,000 FREE Service Messages every month',
      'Click-to-WhatsApp Ads Manager',
      'Upload & manage unlimited contacts',
      'Up to 10 Tags & 5 Custom Attributes',
      'Create template messages',
      'Live Chat Dashboard'
    ],
    addons: []
  },
  {
    id: 2,
    slug: 'starter',
    name: 'Starter Growth',
    subtitle: 'For growing teams',
    monthlyPrice: 1299,
    priceLabel: '₹1,299',
    periodLabel: '/ month',
    billingNote: 'Billed monthly',
    ctaLabel: 'Start for FREE',
    isPopular: false,
    showRatesBox: true,
    featuresHeading: 'FEATURES',
    features: [
      '1 Owner + 5 FREE Agents included',
      'Smart Audience Segregation',
      'Broadcasting & Retargeting',
      'Smart Campaign Manager',
      'Multi-Agent Live Chat',
      'Agent Transfer & Manager Monitoring',
      'Shared Team Inbox',
      'Up to 20 Tags & 20 Groups',
      'Up to 1 GB cloud storage'
    ],
    addons: [
      { name: 'AI Chat Agent', price: '₹1,100/month • charged separately' },
      { name: 'Chatbot Flows', price: '₹2,100/month • charged separately' },
      { name: 'Team Members', price: '₹500/seat • charged separately' }
    ]
  },
  {
    id: 3,
    slug: 'pro',
    name: 'Pro Automation',
    subtitle: 'Most Popular for Scale',
    monthlyPrice: 2999,
    priceLabel: '₹2,999',
    periodLabel: '/ month',
    billingNote: 'Billed monthly',
    ctaLabel: 'Start for FREE',
    isPopular: true,
    showRatesBox: true,
    featuresHeading: 'FEATURES',
    features: [
      'Up to 50 Tags & 35 Contact Group',
      'Campaign Scheduler',
      'Campaign Click Tracking',
      'Campaign Budget & Analytics',
      'Custom Agent Rules',
      'CSV Campaign Scheduler',
      'User Access Control',
      'Automatic Failed Message Retry',
      '1 Owner + 7 Agents included'
    ],
    addons: [
      { name: 'AI Chat Agent', price: '₹1,100/month • charged separately' },
      { name: 'Chatbot Flows', price: '₹2,100/month • charged separately' },
      { name: 'Team Members', price: '₹500/seat • charged separately' }
    ]
  },
  {
    id: 4,
    slug: 'enterprise',
    name: 'Enterprise Scale',
    subtitle: 'For high-volume brands',
    monthlyPrice: 5999,
    priceLabel: '₹5,999',
    periodLabel: '/ month',
    billingNote: 'Billed monthly',
    ctaLabel: 'Start for FREE',
    isPopular: false,
    showRatesBox: true,
    featuresHeading: 'FEATURES',
    features: [
      'Priority Support',
      '1 Owner + 9 Agents included',
      '250 Tags & 100 Group',
      'Download Reports',
      'Turbo Onboarding',
      '1 Webhook'
    ],
    addons: [
      { name: 'AI Chat Agent', price: '₹1,100/month • charged separately' },
      { name: 'Chatbot Flows', price: '₹2,100/month • charged separately' },
      { name: 'Team Members', price: '₹500/seat • charged separately' }
    ]
  }
];

export const PER_MESSAGE_RATES = [
  { label: 'Marketing', value: '₹1.0185' },
  { label: 'Utility', value: '₹0.1357' },
  { label: 'Authentication', value: '₹0.1357' },
  { label: 'Service', value: '₹0.1357' }
];
