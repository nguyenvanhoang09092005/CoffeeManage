import { Badge } from '../components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card';

export interface ModulePlaceholderPageProps {
  title: string;
  phase: string;
  summary: string;
}

export function ModulePlaceholderPage({
  title,
  phase,
  summary,
}: ModulePlaceholderPageProps) {
  return (
    <section className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-foreground">{title}</h1>
        <Badge variant="accent">Kế hoạch {phase}</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Khung phân hệ đã sẵn sàng</CardTitle>
          <CardDescription>{summary}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Quyền truy cập dữ liệu thực tế được kiểm soát trực tiếp bằng RLS trên
            PostgreSQL và API máy chủ ở các phase tiếp theo.
          </p>
        </CardContent>
      </Card>
    </section>
  );
}

export default ModulePlaceholderPage;
