import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '@/App';
import { db, DEFAULT_APP_SETTINGS } from '@/services/database/db';
import { useUIStore, __resetUISettingsStateForTests } from '@/stores/useUIStore';

describe('Borno Studio — UI Integration', () => {
  beforeEach(async () => {
    // Isolate persisted UI settings so one test's language/theme never leaks into the next.
    await db.settings.clear();
    __resetUISettingsStateForTests();
    useUIStore.setState({
      settings: { ...DEFAULT_APP_SETTINGS },
      isExportModalOpen: false,
      isSettingsModalOpen: false,
    });
  });

  it('renders the editor in Bengali by default and allows switching to English', async () => {
    render(<App />);
    expect(await screen.findByText('বর্ণ স্টুডিও')).toBeInTheDocument();

    // Click immediately — while the app is still loading its persisted settings — to prove that
    // the late-arriving initial load cannot overwrite the user's choice.
    fireEvent.click(screen.getByLabelText('ভাষা'));
    await waitFor(() => expect(screen.getByText('Borno Studio')).toBeInTheDocument());

    // Wait until persistence has completed, then confirm the UI is still English.
    await waitFor(async () => {
      const stored = await db.settings.get('app-settings');
      expect(stored?.language).toBe('en');
    });
    expect(screen.getByText('Borno Studio')).toBeInTheDocument();
    expect(screen.queryByText('বর্ণ স্টুডিও')).not.toBeInTheDocument();
    expect(useUIStore.getState().settings.language).toBe('en');

    // And it can be switched back to Bengali.
    fireEvent.click(screen.getByLabelText('Language'));
    await waitFor(() => expect(screen.getByText('বর্ণ স্টুডিও')).toBeInTheDocument());
  });

  it('opens the Export Modal when clicking the Export button', async () => {
    render(<App />);
    const exportBtn = screen.getByRole('button', { name: /ভিডিও এক্সপোর্ট|MP4|Export Video/i });
    fireEvent.click(exportBtn);
    expect(await screen.findByText(/ভিডিও এক্সপোর্ট \(MP4\)|Export Video \(MP4\)/i)).toBeInTheDocument();
  });
});
