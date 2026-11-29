export type RightName = string;

const impliedRights: Record<string, string[]> = {
  'users.manage': ['users.view', 'user-documents.view', 'user-documents.upload', 'user-documents.delete'],
  'articles.manage': ['articles.view', 'articles.create', 'articles.update', 'articles.delete'],
  'services.manage': ['services.view', 'services.create', 'services.update', 'services.delete', 'services.restore'],
  'groups.manage': ['groups.view'],
  'grades.manage': ['grades.view'],
  'rights.manage': ['rights.view'],
  'locations.manage': ['locations.view'],
  'location_groups.manage': ['location_groups.view'],
  'events.manage': ['events.view'],
  'event_participants.manage': ['event_participants.view'],
  'checkins.manage': ['event_participants.view'],
  'payments.manage': ['payments.view', 'payments.create', 'payments.update'],
  'sms.manage': ['sms.view'],
  'dashboard.manage': ['dashboard.view'],
  'reports.manage': ['reports.view', 'reports.export'],
  'segments.manage': ['segments.view'],
  'campaigns.manage': ['campaigns.view'],
  'gdpr.process': ['gdpr.export'],
  'email_templates.manage': ['email_templates.view'],
  'smtp_settings.manage': ['smtp_settings.view'],
};

/**
 * Modules (zones) that the platform operator can disable per organization
 * (API: config/organization-access.php → right_groups). A disabled module wins over
 * every right, including rights implied client-side (e.g. users.manage → user-documents.*).
 */
const moduleRightPrefixes: Record<string, string[]> = {
  users: ['users.'],
  'user-documents': ['user-documents.'],
  groups: ['groups.'],
  rights: ['rights.'],
  locations: ['locations.'],
  services: ['services.', 'sms.view'],
  articles: ['articles.'],
  events: ['events.', 'event_participants.'],
  payments: ['payments.'],
  'custom-fields': ['custom-fields.'],
  grades: ['grades.'],
  campaigns: ['campaigns.'],
  checkins: ['checkins.'],
  dashboard: ['dashboard.'],
  reports: ['reports.'],
  segments: ['segments.'],
  gdpr: ['gdpr.'],
  'smtp-settings': ['smtp_settings.'],
  'email-templates': ['email_templates.'],
};

function isRightInDisabledModule(rightName: RightName, disabledModules: ReadonlySet<string>) {
  for (const module of disabledModules) {
    if (moduleRightPrefixes[module]?.some((prefix) => (prefix.endsWith('.') ? rightName.startsWith(prefix) : rightName === prefix))) {
      return true;
    }
  }
  return false;
}

export function expandRights(rights: Iterable<RightName>) {
  const expanded = new Set(rights);
  let changed = true;

  while (changed) {
    changed = false;
    expanded.forEach((right) => {
      impliedRights[right]?.forEach((impliedRight) => {
        if (!expanded.has(impliedRight)) {
          expanded.add(impliedRight);
          changed = true;
        }
      });
    });
  }

  return expanded;
}

export function hasRight(rights: Set<RightName>, rightName: RightName) {
  return rights.has(rightName);
}

export function hasAnyRight(rights: Set<RightName>, rightNames: RightName[] = []) {
  return rightNames.length === 0 || rightNames.some((right) => hasRight(rights, right));
}

export function hasAllRights(rights: Set<RightName>, rightNames: RightName[] = []) {
  return rightNames.every((right) => hasRight(rights, right));
}

export function extractDisabledModules(user: { disabled_modules?: string[] } | null | undefined) {
  return new Set(user?.disabled_modules ?? []);
}

export function extractUserRights(user: { groups?: Array<{ rights?: Array<{ name?: string }> }>; disabled_modules?: string[] } | null | undefined) {
  const baseRights = new Set<string>();
  user?.groups?.forEach((group) => {
    group.rights?.forEach((right) => {
      if (right.name) baseRights.add(right.name);
    });
  });

  if (user && baseRights.size === 0) {
    baseRights.add('profile.view');
  }

  const disabledModules = extractDisabledModules(user);
  const expanded = expandRights(baseRights);
  if (disabledModules.size === 0) return expanded;

  return new Set(Array.from(expanded).filter((right) => !isRightInDisabledModule(right, disabledModules)));
}
