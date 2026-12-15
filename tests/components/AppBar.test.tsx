import React from 'react';
import { render, screen, within } from '@testing-library/react';
import AppBar from '@/components/layout/AppBar';

// Mock next/navigation
jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: jest.fn(),
  }),
  usePathname: () => '/',
}));

describe('AppBar', () => {
  it('renders the app title', () => {
    render(<AppBar />);
    expect(within(screen.getByRole('banner')).getByText('CogArc - Cognitive Architecture Showcase')).toBeInTheDocument();
  });

  it('renders navigation items', () => {
    render(<AppBar />);
    const navigation = within(screen.getByRole('navigation'));
    for (const name of ['Dashboard', 'Multi-modal', 'Agentic Systems', 'Skydive MCP']) {
      expect(navigation.getByRole('button', { name: new RegExp('^' + name + '$') })).toBeInTheDocument();
    }
  });
});
