import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InternalSessionProvider } from '@vehicleops/internal-auth';
import '@vehicleops/ui/styles.css';
import { App } from './App';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <InternalSessionProvider>
          <App />
        </InternalSessionProvider>
      </QueryClientProvider>
    </BrowserRouter>
  </StrictMode>,
);
