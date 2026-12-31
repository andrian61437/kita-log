export const AVATAR_COLORS = [
  { name: 'Cobalt Blue', hex: '#2563EB' },
  { name: 'Warm Orange', hex: '#F97316' },
  { name: 'Emerald', hex: '#10B981' },
  { name: 'Violet', hex: '#8B5CF6' },
  { name: 'Rose', hex: '#EC4899' },
  { name: 'Teal', hex: '#14B8A6' },
  { name: 'Amber', hex: '#D97706' },
  { name: 'Midnight', hex: '#0F172A' },
];

export const OWNER_ROLES = [
  'Store Owner',
  'Co-Owner',
  'Manager',
  'Cashier',
  'Online Seller',
];

export const DEFAULT_PROFILE_CUSTOMIZATION = {
  photo_uri: null,
  role: 'Store Owner',
  bio: '',
};

export function isValidAvatarColor(hex) {
  return typeof hex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(hex.trim());
}

export function getUserInitials(username = '', email = '') {
  const cleanName = String(username || '').trim();
  if (cleanName) {
    const parts = cleanName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return cleanName.slice(0, 2).toUpperCase();
  }
  const cleanEmail = String(email || '').trim();
  if (cleanEmail) {
    return cleanEmail[0].toUpperCase();
  }
  return 'U';
}

export function sanitizeProfileCustomization(input = {}) {
  const rawPhoto = input?.photo_uri;
  const validPhoto =
    typeof rawPhoto === 'string' &&
    rawPhoto.trim().length > 0 &&
    /^(data:image\/|https?:\/\/|file:\/\/|blob:)/i.test(rawPhoto.trim())
      ? rawPhoto.trim()
      : null;

  const rawRole = String(input?.role || '').trim();
  const role = OWNER_ROLES.includes(rawRole)
    ? rawRole
    : rawRole
    ? rawRole.slice(0, 40)
    : DEFAULT_PROFILE_CUSTOMIZATION.role;

  const bio = String(input?.bio || '').trim().slice(0, 140);

  return {
    photo_uri: validPhoto,
    role,
    bio,
  };
}
