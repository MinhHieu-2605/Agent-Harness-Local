export interface ProjectSourceLine { path: string; line: number; anchor: string; }
export type OpenProjectSource = (projectId: string, source: ProjectSourceLine) => void;

export interface ProjectAnalysis {
  projectId: string;
  dependencies: {
    name: string;
    declared: string;
    declaredSource: ProjectSourceLine;
    locked?: string;
    lockedSource?: ProjectSourceLine;
  }[];
  scripts: { name: string; command: string; source: ProjectSourceLine }[];
  configurations: {
    source: ProjectSourceLine;
    kind: 'config' | 'devApiProxy' | 'buildOutput' | 'desktop';
    detail?: string;
  }[];
  unverified: ('lockfile' | 'lockfileMismatch' | 'backendRuntime' | 'deployment')[];
  unverifiedFiles?: string[];
  omitted?: { dependencies?: number; scripts?: number };
}
