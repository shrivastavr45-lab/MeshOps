import { Server } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { env } from '@/lib/env';

export function WorkspacePlaceholderPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="grid gap-6 md:grid-cols-[220px_1fr]">
        <aside className="rounded-lg border border-border bg-card p-4">
          <p className="mb-3 font-mono text-xs uppercase tracking-wider text-muted-foreground">
            Workspace Shell
          </p>
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            <li className="rounded-md bg-secondary px-2.5 py-1.5 font-medium text-foreground">
              System Shell
            </li>
            <li className="px-2.5 py-1.5">Services (Phase 2+)</li>
            <li className="px-2.5 py-1.5">Metrics & Traces (Phase 4)</li>
            <li className="px-2.5 py-1.5">Incidents & RCA (Phase 5–6)</li>
          </ul>
        </aside>

        <Card>
          <CardHeader>
            <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-md border border-border bg-secondary text-primary">
              <Server className="h-4 w-4" />
            </div>
            <CardTitle>Application Layout Placeholder</CardTitle>
            <CardDescription>
              Phase 1 repository foundation is active. Control-plane auth,
              telemetry dashboards, and incident workflows will be mounted here
              in subsequent phases.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <div className="rounded-md border border-border bg-background px-3 py-2 font-mono text-xs">
              API Base URL: {env.VITE_API_BASE_URL}
            </div>
          </CardContent>
          <CardFooter className="gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to="/">Back to Landing</Link>
            </Button>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
