export const MODEL = 'HuggingFaceTB/SmolLM2-360M-Instruct';
export const MODEL_REVISION = 'a10cc1512eabd3dde888204e902eca88bddb4951';
export const MODEL_DOWNLOAD_MB = 390;
export const MAX_QUESTION = 1200;

export const sanaSources = {
  integrations: {
    label: 'Sana: Integrations 101',
    url: 'https://support.sana.ai/en/articles/148543-integrations-101',
  },
  mcp: {
    label: 'Sana: MCP integration guide',
    url: 'https://support.sana.ai/en/articles/357502-mcp-integration-guide',
  },
};

export const sanaTopics = [
  {
    label: 'Compare integration types',
    question: 'What is the difference between private, centralized, and shared integrations in Sana Agents?',
    notes: 'Private: each person connects their own account. The source account determines what that person can see. Centralized: a workspace owner sets up a common connector, and source permissions still apply to each user. Shared: a workspace owner selects the content and manages its audience in Sana. Source permissions are not automatically mirrored.',
  },
  {
    label: 'Explain permissions',
    question: 'How do permissions differ for centralized and shared Sana integrations? Give an example.',
    notes: 'With a centralized integration, two people can use the same connector but get different answers because their source permissions differ. With a shared integration, the included folders and the Sana audience determine visibility. For example, sharing a SharePoint folder in Sana can make items visible to someone without matching SharePoint access. Limit the scope and test with a regular account before broadening access.',
  },
  {
    label: 'Walk through an MCP example',
    question: 'How does a Sana MCP connector work? Give a read-only example.',
    notes: 'MCP (Model Context Protocol) lets Sana Agents use tools from a remote MCP server. A workspace admin configures the server, chooses the audience and allows specific tools. Users authenticate when the server requires it. For example, allow a tool for looking up a ticket without enabling tools that create or edit tickets. Use a trusted server and the minimum necessary permissions.',
  },
] as const;

export type ChatTurn = { role: 'user' | 'assistant'; content: string };

export function sanaPrompt(turns: ChatTurn[]): { role: 'system' | ChatTurn['role']; content: string }[] {
  const notes = [
    'Private integration: Each user connects their own account. The source permissions of that account apply.',
    'Centralized integration: A workspace owner sets up a common connector. Source permissions still apply per user.',
    'Shared integration: A workspace owner chooses the content and audience in Sana. Source permissions are not mirrored.',
    'MCP stands for Model Context Protocol. It lets Sana connect to a remote tool server. An admin chooses the audience and allowed tools; users authenticate when required. A read-only tool can look up a ticket without changing it.',
  ].join('\n');
  const recent = turns.slice(-5).map(({ role, content }) => ({
    role,
    // Keep user text from impersonating a SmolLM chat-template boundary.
    content: content.slice(0, MAX_QUESTION).replaceAll('<|', '‹|'),
  }));
  const question = recent.pop()?.content ?? '';
  return [
    {
      role: 'system',
      content: 'You teach Sana Agents integrations in plain English. Answer from the supplied facts. If the facts do not cover a detail, say so. Never claim to connect accounts or run tools.',
    },
    ...recent,
    {
      role: 'user',
      content: `Sana Agents facts:\n${notes}\n\nUse those facts to answer this question.\nQuestion: ${question}`,
    },
  ];
}

/** Chat input returns the original turns plus one generated assistant turn. */
export function assistantReply(generated: string | { role: string; content: string }[] | undefined): string {
  if (typeof generated === 'string') return generated.trim();
  const last = generated?.at(-1);
  return last?.role === 'assistant' ? last.content.trim() : '';
}
