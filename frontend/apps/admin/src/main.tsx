import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InternalSessionProvider } from '@vehicleops/internal-auth';
import '@vehicleops/ui/styles.css';
import './app.css';
import { App } from './App';

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <InternalSessionProvider onSessionCleared={() => queryClient.clear()}>
          <App />
        </InternalSessionProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
