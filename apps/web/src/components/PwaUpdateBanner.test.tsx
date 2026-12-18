import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PwaUpdateBanner } from './PwaUpdateBanner';

describe('PwaUpdateBanner', () => {
  it('renders nothing when no update is available', () => {
    const { container } = render(
      <PwaUpdateBanner
        needRefresh={false}
        onUpdate={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('shows Vietnamese update prompt and handles update/dismiss actions', () => {
    const onUpdate = vi.fn();
    const onDismiss = vi.fn();

    render(
      <PwaUpdateBanner
        needRefresh={true}
        onUpdate={onUpdate}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent(/có bản mới/i);

    fireEvent.click(screen.getByRole('button', { name: /cập nhật/i }));
    expect(onUpdate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /để sau/i }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
