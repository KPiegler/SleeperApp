import { useLeagueData } from '../context/LeagueDataContext';
import { SettingsPanel } from '../live/settings/SettingsPanel';

export function WatchpartySettings({ onPreview }: { onPreview?: (scenarioId: string) => void }) {
  const { teams } = useLeagueData();
  return (
    <div className="page">
      <SettingsPanel teams={teams} onPreview={onPreview} />
    </div>
  );
}
