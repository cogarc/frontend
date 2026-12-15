import type { Metadata } from 'next';
import PageContainer from '@/components/layout/PageContainer';
import { SkydiveChat } from '@/features/skydive/SkydiveChat';

export const metadata: Metadata = { title: 'Skydive MCP | CogArc', description: 'A conversational UI demo with browser AI and two MCP services.' };
export const dynamic = 'force-dynamic';

export default function Page() {
  return <PageContainer><SkydiveChat enabled={process.env.SKYDIVE_ENABLE_MCP === '1'} /></PageContainer>;
}
