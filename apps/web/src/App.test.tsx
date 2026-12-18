import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('renders application title in Vietnamese and environment label', () => {
    render(<App appEnv="development" />);

    expect(
      screen.getByRole('heading', { name: /quản lý quán cà phê/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/môi trường: development/i)).toBeInTheDocument();
  });
});
