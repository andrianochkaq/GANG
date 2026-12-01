import type { LinkResult } from '../../api/accountTypes';

// What every add flow reports: the answer of the API, the contact shown to
// the person, and the password typed for a new email login (if any).
export type LinkFlowProps = {
  onResult: (result: LinkResult, contact: string, password?: string) => void;
  onCancel: () => void;
};
