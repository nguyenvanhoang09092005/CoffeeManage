import { Card, CardContent, CardHeader } from '../ui/card';

export function StatusBannerSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Đang tải trạng thái quán"
      className="h-14 w-full animate-pulse rounded-xl border border-border/70 bg-muted/60"
    />
  );
}

export function KpiGridSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Đang tải chỉ số KPI"
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="border-border/70">
          <CardHeader className="pb-2">
            <div className="h-3.5 w-24 animate-pulse rounded bg-muted" />
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="h-7 w-32 animate-pulse rounded bg-muted" />
            <div className="h-4 w-40 animate-pulse rounded bg-muted/80" />
            <div className="h-7 w-full animate-pulse rounded bg-muted/60" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function ChartCardSkeleton({ tall = false }: { tall?: boolean }) {
  return (
    <Card aria-busy="true" className="border-border/70">
      <CardHeader className="space-y-2 pb-2">
        <div className="h-5 w-56 animate-pulse rounded bg-muted" />
        <div className="h-3.5 w-40 animate-pulse rounded bg-muted/70" />
      </CardHeader>
      <CardContent>
        <div
          className={`w-full animate-pulse rounded-lg bg-muted/60 ${tall ? 'h-56' : 'h-48'}`}
        />
      </CardContent>
    </Card>
  );
}

export function ActionListSkeleton() {
  return (
    <Card aria-busy="true" className="border-border/70">
      <CardHeader className="pb-2">
        <div className="h-5 w-40 animate-pulse rounded bg-muted" />
      </CardHeader>
      <CardContent className="space-y-2.5">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-12 w-full animate-pulse rounded-lg bg-muted/60" />
        ))}
      </CardContent>
    </Card>
  );
}
