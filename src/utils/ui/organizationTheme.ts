/**
 * Optional per-organization UI theme (`style_settings` from the public
 * organization lookup). Every key is optional; anything missing or invalid
 * keeps the default style from index.css. Values are re-validated here
 * because they become CSS custom properties.
 */
export type OrganizationShade = '50' | '100' | '200' | '300' | '400' | '500' | '600' | '700' | '800' | '900' | '950';
export type OrganizationPalette = Partial<Record<OrganizationShade, string>>;

export type OrganizationStyleSettings = {
  colors?: Partial<Record<'primary' | 'neutral' | 'info' | 'accent', OrganizationPalette>>;
  text?: string;
  heading?: string;
  background?: string;
  sidebar?: Partial<Record<'background' | 'text' | 'hover', string>>;
  font_family?: string;
};

const STORAGE_KEY = 'sifu.organizationStyle';
const COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FONT_PATTERN = /^[A-Za-z0-9 ,'"-]{1,200}$/;

/** Palette name from the API → Tailwind color families it drives in index.css. */
const PALETTE_TARGETS: Record<string, readonly string[]> = {
  primary: ['indigo', 'emerald'],
  neutral: ['slate'],
  info: ['blue'],
  accent: ['violet', 'purple'],
};

const SHADES: readonly string[] = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'];

let appliedProperties: string[] = [];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isColor(value: unknown): value is string {
  return typeof value === 'string' && COLOR_PATTERN.test(value);
}

/** Converts validated settings into CSS custom properties; unknown keys are ignored. */
export function organizationThemeVariables(settings: unknown): Record<string, string> {
  const variables: Record<string, string> = {};
  if (!isRecord(settings)) return variables;

  if (isRecord(settings.colors)) {
    for (const [palette, families] of Object.entries(PALETTE_TARGETS)) {
      const shades = settings.colors[palette];
      if (!isRecord(shades)) continue;

      for (const shade of SHADES) {
        const color = shades[shade];
        if (!isColor(color)) continue;
        for (const family of families) variables[`--color-${family}-${shade}`] = color;
      }
    }
  }

  if (isColor(settings.text)) variables['--text'] = settings.text;
  if (isColor(settings.heading)) variables['--text-h'] = settings.heading;
  if (isColor(settings.background)) variables['--bg'] = settings.background;

  if (isRecord(settings.sidebar)) {
    const { background, text, hover } = settings.sidebar;
    if (isColor(background)) {
      variables['--sidebar-bg'] = background;
      variables['--sidebar-bg-via'] = background;
      variables['--sidebar-bg-to'] = background;
    }
    if (isColor(text)) variables['--sidebar-text'] = text;
    if (isColor(hover)) variables['--sidebar-hover'] = hover;
  }

  if (typeof settings.font_family === 'string' && FONT_PATTERN.test(settings.font_family)) {
    variables['--sans'] = settings.font_family;
    variables['--heading'] = settings.font_family;
    variables['--font-sans'] = settings.font_family;
  }

  return variables;
}

/** Applies the organization theme, or restores the default style when settings are empty/null. */
export function applyOrganizationTheme(settings: unknown): void {
  const root = document.documentElement;
  for (const property of appliedProperties) root.style.removeProperty(property);

  const variables = organizationThemeVariables(settings);
  for (const [property, value] of Object.entries(variables)) root.style.setProperty(property, value);
  appliedProperties = Object.keys(variables);

  try {
    if (appliedProperties.length > 0) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ origin: window.location.origin, settings }));
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Storage may be unavailable (private mode); the theme still applies for this page.
  }
}

/** Re-applies the last known theme for this origin before the API answers, avoiding a default-style flash. */
export function applyCachedOrganizationTheme(): void {
  try {
    const cached: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (isRecord(cached) && cached.origin === window.location.origin) applyOrganizationTheme(cached.settings);
  } catch {
    // Ignore unreadable cache; the default style stays until the API responds.
  }
}
