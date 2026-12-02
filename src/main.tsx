import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import './i18n';
import AppRoutes from './routes/AppRoutes';
import { AuthProvider } from './context/AuthContext';
import { loadRuntimeConfig } from './config/runtimeConfig';
import { organizationConfigService } from './services/OrganizationConfigService';
import { applyCachedOrganizationTheme, applyOrganizationTheme } from './utils/ui/organizationTheme';

applyCachedOrganizationTheme();

loadRuntimeConfig().finally(() => {
  // Optional organization styles; without them (or on lookup failure) the default style stays.
  organizationConfigService
    .getStyleSettingsForCurrentUrl()
    .then(applyOrganizationTheme)
    .catch(() => undefined);

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </StrictMode>,
  );
});
