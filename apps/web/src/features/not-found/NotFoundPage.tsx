import { AlertTriangle } from 'lucide-react';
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

export function NotFoundPage() {
  return (
    <div className="mx-auto flex max-w-lg px-4 py-20 sm:px-6">
      <Card className="w-full">
        <CardHeader>
          <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-md border border-border bg-destructive/15 text-destructive">
            <AlertTriangle className="h-4 w-4" />
          </div>
          <CardTitle>404 — Route Not Found</CardTitle>
          <CardDescription>
            The requested MeshOps path does not exist in this workspace.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="font-mono text-xs text-muted-foreground">
            Check the URL or return to the overview page.
          </p>
        </CardContent>
        <CardFooter>
          <Button asChild size="sm">
            <Link to="/">Return to MeshOps</Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
