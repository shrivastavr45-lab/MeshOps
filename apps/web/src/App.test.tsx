import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppRoutes } from '@/app/router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardTitle } from '@/components/ui/card';
import { createQueryClient } from '@/lib/query-client';

function renderAtRoute(initialEntry: string) {
  const queryClient = createQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('MeshOps application shell', () => {
  it('renders the MeshOps title and landing page', () => {
    renderAtRoute('/');
    expect(screen.getByText('MeshOps')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Developer-first observability and incident investigation/i
      )
    ).toBeInTheDocument();
  });

  it('renders the application layout placeholder at /app', () => {
    renderAtRoute('/app');
    expect(
      screen.getByText('Application Layout Placeholder')
    ).toBeInTheDocument();
  });

  it('renders the not-found route for unknown paths', () => {
    renderAtRoute('/non-existent-route');
    expect(screen.getByText(/404 — Route Not Found/i)).toBeInTheDocument();
  });

  it('renders reusable Button and Card primitives', () => {
    render(
      <Card>
        <CardTitle>Service Card</CardTitle>
        <CardContent>
          <Button>Inspect</Button>
        </CardContent>
      </Card>
    );
    expect(screen.getByText('Service Card')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Inspect' })).toBeInTheDocument();
  });
});
