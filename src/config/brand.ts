export interface WhiteLabelBrandConfig {
  appName: string;
  appShortTag: string;
  tagline: string;
  currencyName: string;
  currencySymbol: string;
  accentColor: string;
}

export const DEFAULT_BRAND_CONFIG: WhiteLabelBrandConfig = {
  appName: 'ROYAL ESPORTS',
  appShortTag: 'RE',
  tagline: 'Dominate the Arena',
  currencyName: 'Brutal Coins',
  currencySymbol: 'BC',
  accentColor: '#7C3AED',
};

export const ROLE_ACCESS_POLICY = {
  ownerLabel: 'Super Admin (Owner)',
  staffLabel: 'Staff / Moderator',
  playerLabel: 'Player',
  managementCanJoinSlots: false as const,
};

export function resolveBrandConfig(
  override?: Partial<WhiteLabelBrandConfig> | null
): WhiteLabelBrandConfig {
  const cleanHex =
    typeof override?.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(override.accentColor.trim())
      ? override.accentColor.trim().toUpperCase()
      : DEFAULT_BRAND_CONFIG.accentColor;

  return {
    appName: override?.appName?.trim() || DEFAULT_BRAND_CONFIG.appName,
    appShortTag:
      (override?.appShortTag?.trim() || DEFAULT_BRAND_CONFIG.appShortTag)
        .toUpperCase()
        .slice(0, 4),
    tagline: override?.tagline?.trim() || DEFAULT_BRAND_CONFIG.tagline,
    currencyName: override?.currencyName?.trim() || DEFAULT_BRAND_CONFIG.currencyName,
    currencySymbol:
      (override?.currencySymbol?.trim() || DEFAULT_BRAND_CONFIG.currencySymbol)
        .toUpperCase()
        .slice(0, 6),
    accentColor: cleanHex,
  };
}

export function formatCurrencyFullName(brand?: Partial<WhiteLabelBrandConfig> | null): string {
  const resolved = resolveBrandConfig(brand);
  return `${resolved.currencyName} (${resolved.currencySymbol})`;
}
