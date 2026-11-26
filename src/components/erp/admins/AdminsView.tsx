import { UserManagementView } from '../members/MembersView';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

export function AdminsView() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  // `?search=` seeds the list filter (global header search); keyed so a new query remounts the list.
  const routeSearch = searchParams.get('search') ?? '';
  return (
    <UserManagementView
      key={routeSearch}
      initialSearch={routeSearch}
      resource="administrators"
      title={t('admins.title')}
      addLabel={t('admins.add')}
      countLabel={t('admins.countLabel')}
      singularLabel={t('admins.singularLabel')}
      showGroupsInList
      useRelationTabs
    />
  );
}
