import Link from '@mui/material/Link';
import PageContainer from '@/components/layout/PageContainer';
import AgenticSystems from '@/features/agentic/AgenticSystems';

export default function AgenticPage() {
  return (
    <PageContainer>
      <Link href="/lessons/agent-recovery/index.html" sx={{ display: 'inline-block', mb: 2 }}>
        Try the recovery simulation
      </Link>
      <AgenticSystems />
    </PageContainer>
  );
}
