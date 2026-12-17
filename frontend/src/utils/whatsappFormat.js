/**
 * Format Meta WhatsApp Cloud API messaging_limit_tier into a human-readable 24h sending limit
 */
export function formatMessagingTier(tier) {
  const key = String(tier || 'TIER_250').toUpperCase().trim();
  const map = {
    TIER_50: '50 msgs / 24h',
    TIER_250: '250 msgs / 24h',
    TIER_1K: '1,000 msgs / 24h',
    TIER_10K: '10,000 msgs / 24h',
    TIER_100K: '1,00,000 msgs / 24h',
    TIER_UNLIMITED: 'Unlimited / 24h',
    UNLIMITED: 'Unlimited / 24h'
  };
  return map[key] || key.replace(/^TIER_/, '').replace(/_/g, ' ');
}
