import { ArrowRight, GitBranch, Layers, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { env } from '@/lib/env';

const foundationPillars = [
  {
    title: 'OpenTelemetry Native',
    description:
      'Built around OTLP metrics, logs, and distributed traces without custom wire protocols.',
    icon: Layers,
  },
  {
    title: 'Decoupled Control Plane',
    description:
      'Modular Django REST control plane backed by PostgreSQL with strict tenant isolation.',
    icon: ShieldCheck,
  },
  {
    title: 'Root-Cause Investigation',
    description:
      'Designed for dependency topology, statistical anomalies, and incident evidence correlation.',
    icon: GitBranch,
  },
];

export function LandingPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
      <section className="space-y-6 pb-12">
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 font-mono text-xs text-muted-foreground">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Repository Foundation Active
        </div>

        <div className="max-w-3xl space-y-4">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Developer-first observability and incident investigation.
          </h1>
          <p className="text-base text-muted-foreground sm:text-lg">
            MeshOps collects and correlates metrics, structured logs, and
            distributed traces to help engineering teams isolate service
            degradation and verify root causes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button asChild size="lg">
            <Link to="/app">
              Open Application Shell
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button variant="outline" size="lg" asChild>
            <a
              href={`${env.VITE_API_BASE_URL}/health/`}
              target="_blank"
              rel="noreferrer"
            >
              API Health Endpoint
            </a>
          </Button>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {foundationPillars.map((pillar) => {
          const Icon = pillar.icon;
          return (
            <Card key={pillar.title}>
              <CardHeader>
                <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-md border border-border bg-secondary text-primary">
                  <Icon className="h-4 w-4" />
                </div>
                <CardTitle className="text-base">{pillar.title}</CardTitle>
                <CardDescription>{pillar.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <span className="font-mono text-xs text-muted-foreground">
                  status: scaffolded
                </span>
              </CardContent>
            </Card>
          );
        })}
      </section>
    </div>
  );
}
