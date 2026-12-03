import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import '../i18n';
import { lazyPage } from './lazyPage';

afterEach(cleanup);

describe('lazyPage', () => {
  it('shows skeleton blocks first, then the screen', async () => {
    let finish: (module: { default: () => JSX.Element }) => void = () => undefined;
    const loading = new Promise<{ default: () => JSX.Element }>((resolve) => {
      finish = resolve;
    });
    render(lazyPage(() => loading));

    expect(screen.getByRole('status').textContent).toBe('Завантажуємо екран…');
    expect(screen.queryByText('Екран')).toBeNull();

    finish({ default: () => <p>Екран</p> });
    expect(await screen.findByText('Екран')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
