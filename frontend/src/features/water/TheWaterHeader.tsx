import { useCallback, useState } from 'react';
import { useLocation } from 'react-router-dom';

import type { WaterEntry } from '../../api/waterTypes';
import { APP_PATHS } from '../../routes/paths';
import TheWaterPill from './TheWaterPill';
import WaterBehindBanner from './WaterBehindBanner';
import WaterUndoToast from './WaterUndoToast';
import { HEADER_ADD_ML } from './waterFormat';
import { shouldShowBehindBanner } from './waterStatus';
import { useAddWater, useRemoveWater, useWaterSettings, useWaterStatus } from './useWater';

// The water part of the top of every logged-in screen: the pill with one
// tap for a glass, the «behind» banner and the undo toast. All of it is
// hidden while water is off, and the pill alone while the «show in header»
// setting is off. It reads the same queries as the Water page.
export default function TheWaterHeader() {
  const { pathname } = useLocation();
  const settings = useWaterSettings().data;
  const isEnabled = settings?.isEnabled ?? false;
  const status = useWaterStatus(isEnabled).data;
  const addWater = useAddWater();
  const removeWater = useRemoveWater();
  const [undoEntry, setUndoEntry] = useState<WaterEntry | null>(null);
  const closeToast = useCallback(() => setUndoEntry(null), []);

  if (!isEnabled || !settings || !status) {
    return null;
  }

  const hasPill = settings.hasInHeader;
  // On the Water page the banner would point to the page itself.
  const hasBanner = shouldShowBehindBanner(status) && pathname !== APP_PATHS.water;

  function handleAdd() {
    addWater.mutate(HEADER_ADD_ML, { onSuccess: (result) => setUndoEntry(result.entry) });
  }

  function handleUndo() {
    if (undoEntry) {
      removeWater.mutate(undoEntry.id);
    }
    setUndoEntry(null);
  }

  return (
    <>
      {(hasPill || hasBanner) && (
        <div className="fc-waterbar">
          {hasPill && (
            <TheWaterPill totalMl={status.totalMl} goalMl={status.goalMl} onAdd={handleAdd} />
          )}
          {hasBanner && <WaterBehindBanner totalMl={status.totalMl} goalMl={status.goalMl} />}
        </div>
      )}
      {undoEntry && (
        <WaterUndoToast amountMl={undoEntry.amountMl} onUndo={handleUndo} onClose={closeToast} />
      )}
    </>
  );
}
