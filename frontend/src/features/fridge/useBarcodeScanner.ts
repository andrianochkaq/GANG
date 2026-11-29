import { useEffect, useRef, useState, type RefObject } from 'react';

import type { ScannedFormat } from './barcodeFormat';

// Where the camera is: asking, showing frames, or why it cannot be used.
export type CameraState = 'starting' | 'scanning' | 'denied' | 'unavailable';

export type ScanHit = { text: string; format: ScannedFormat };

// How often a frame is checked by the browser's own detector.
const DETECT_INTERVAL_MS = 250;

const NATIVE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

type DetectedBarcode = { rawValue: string; format: string };
type NativeDetector = { detect(source: HTMLVideoElement): Promise<DetectedBarcode[]> };
type NativeDetectorClass = {
  new (options: { formats: string[] }): NativeDetector;
  getSupportedFormats?: () => Promise<string[]>;
};

function toFormat(format: string): ScannedFormat {
  const known: ScannedFormat[] = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
  const name = format.toLowerCase() as ScannedFormat;
  return known.includes(name) ? name : 'unknown';
}

// The browser's BarcodeDetector (Chrome, Edge, Android), when it reads EAN.
async function getNativeDetector(): Promise<NativeDetector | null> {
  const detectorClass = (window as unknown as { BarcodeDetector?: NativeDetectorClass })
    .BarcodeDetector;
  if (!detectorClass) return null;
  try {
    const supported = (await detectorClass.getSupportedFormats?.()) ?? NATIVE_FORMATS;
    const formats = NATIVE_FORMATS.filter((format) => supported.includes(format));
    return formats.length > 0 ? new detectorClass({ formats }) : null;
  } catch {
    return null;
  }
}

// ZXing in JavaScript for the others (Safari, Firefox); loaded only then.
async function startZxing(
  stream: MediaStream,
  video: HTMLVideoElement,
  onHit: (hit: ScanHit) => void,
): Promise<() => void> {
  const [zxingBrowser, zxing] = await Promise.all([
    import('@zxing/browser'),
    import('@zxing/library'),
  ]);
  const formatNames = new Map<number, ScannedFormat>([
    [zxing.BarcodeFormat.EAN_13, 'ean_13'],
    [zxing.BarcodeFormat.EAN_8, 'ean_8'],
    [zxing.BarcodeFormat.UPC_A, 'upc_a'],
    [zxing.BarcodeFormat.UPC_E, 'upc_e'],
  ]);
  const hints = new Map([[zxing.DecodeHintType.POSSIBLE_FORMATS, [...formatNames.keys()]]]);
  const reader = new zxingBrowser.BrowserMultiFormatReader(hints);
  const controls = await reader.decodeFromStream(stream, video, (result) => {
    if (result) {
      onHit({
        text: result.getText(),
        format: formatNames.get(result.getBarcodeFormat()) ?? 'unknown',
      });
    }
  });
  return () => controls.stop();
}

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

// Opens the back camera into `videoRef` and calls `onHit` for every code it
// reads, until `isActive` turns false or the component goes away. The camera
// light goes off then too.
export function useBarcodeScanner(
  videoRef: RefObject<HTMLVideoElement>,
  isActive: boolean,
  onHit: (hit: ScanHit) => void,
): CameraState {
  const [state, setState] = useState<CameraState>('starting');
  const onHitRef = useRef(onHit);
  onHitRef.current = onHit;

  useEffect(() => {
    if (!isActive) return undefined;
    let isStopped = false;
    let stream: MediaStream | null = null;
    let stopDecoding: (() => void) | null = null;
    setState('starting');

    async function start() {
      const video = videoRef.current;
      if (!navigator.mediaDevices?.getUserMedia || !video) {
        setState('unavailable');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch (error) {
        const name = error instanceof DOMException ? error.name : '';
        setState(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable');
        return;
      }
      if (isStopped) {
        stopStream(stream);
        return;
      }
      const hit = (scan: ScanHit) => onHitRef.current(scan);
      const detector = await getNativeDetector();
      if (detector) {
        video.srcObject = stream;
        try {
          await video.play();
        } catch {
          // Autoplay of a muted inline video is allowed; a refusal only delays frames.
        }
        let isBusy = false;
        const timer = window.setInterval(async () => {
          if (isBusy || video.readyState < 2) return;
          isBusy = true;
          try {
            const [found] = await detector.detect(video);
            if (found) hit({ text: found.rawValue, format: toFormat(found.format) });
          } catch {
            // A frame that cannot be read is skipped.
          } finally {
            isBusy = false;
          }
        }, DETECT_INTERVAL_MS);
        stopDecoding = () => window.clearInterval(timer);
      } else {
        try {
          stopDecoding = await startZxing(stream, video, hit);
        } catch {
          stopStream(stream);
          setState('unavailable');
          return;
        }
      }
      if (isStopped) {
        stopDecoding();
        stopStream(stream);
        return;
      }
      setState('scanning');
    }

    void start();
    return () => {
      isStopped = true;
      stopDecoding?.();
      stopStream(stream);
    };
  }, [isActive, videoRef]);

  return state;
}
