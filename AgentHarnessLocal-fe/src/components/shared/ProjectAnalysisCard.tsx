import { useId } from 'react';
import type { OpenProjectSource, ProjectAnalysis, ProjectSourceLine } from '../../config/projectAnalysis.config';
import { createProjectSourceFile } from '../../core/utils/projectSource.util';
import { useTranslation } from '../../effects/useTranslation.effect';

const CONFIGURATION_LABELS: Record<ProjectAnalysis['configurations'][number]['kind'], string> = {
  config: 'Project configuration',
  devApiProxy: 'Development API proxy',
  buildOutput: 'Build output configuration',
  desktop: 'Desktop configuration',
};

const UNVERIFIED_LABELS: Record<ProjectAnalysis['unverified'][number], string> = {
  lockfile: 'Locked versions could not be verified from an npm lockfile.',
  lockfileMismatch: 'Some dependency versions could not be matched to the npm lockfile.',
  backendRuntime: 'Backend runtime and API behavior were not verified.',
  deployment: 'Deployment and production behavior were not verified.',
};

function SourceLink({ projectId, source, onOpen }: { projectId: string; source: ProjectSourceLine; onOpen?: OpenProjectSource }) {
  const t = useTranslation();
  if (!createProjectSourceFile(projectId, source)) return <span className="project-analysis-note">{t('Source location unavailable')}</span>;
  const location = `${source.path}:${source.line}`;
  return onOpen ? <button type="button" className="project-analysis-source" onClick={() => onOpen(projectId, source)}>{location}</button> : <span>{location}</span>;
}

export function ProjectAnalysisCard({ analysis, onOpen }: { analysis: ProjectAnalysis; onOpen?: OpenProjectSource }) {
  const t = useTranslation();
  const titleId = useId();
  const { dependencies, scripts, configurations, projectId, unverified, unverifiedFiles, omitted } = analysis;

  return <section className="project-analysis" aria-labelledby={titleId}>
    <h2 id={titleId}>{t('Project analysis')}</h2>
    {(dependencies.length > 0 || !!omitted?.dependencies) && <div>
      <h3>{t('Direct dependencies')}</h3>
      <ul>{dependencies.map(({ name, declared, declaredSource, locked, lockedSource }) => <li key={name}>
        <code>{name}</code>
        <div>{t('Declared')} <code>{declared}</code> <SourceLink projectId={projectId} source={declaredSource} onOpen={onOpen} /></div>
        {locked && lockedSource
          ? <div>{t('Locked')} <code>{locked}</code> <SourceLink projectId={projectId} source={lockedSource} onOpen={onOpen} /></div>
          : <div className="project-analysis-note">{t('Locked version unverified')}</div>}
      </li>)}</ul>
      {!!omitted?.dependencies && <p className="project-analysis-note">{t('Dependencies omitted ({count})').replace('{count}', String(omitted.dependencies))}</p>}
    </div>}
    {(scripts.length > 0 || !!omitted?.scripts) && <div>
      <h3>{t('npm scripts')}</h3>
      <ul>{scripts.map(({ name, command, source }) => <li key={name}>
        <code>{name}</code> <SourceLink projectId={projectId} source={source} onOpen={onOpen} />
        <div><code>{command}</code></div>
      </li>)}</ul>
      {!!omitted?.scripts && <p className="project-analysis-note">{t('Scripts omitted ({count})').replace('{count}', String(omitted.scripts))}</p>}
    </div>}
    {configurations.length > 0 && <div>
      <h3>{t('Configuration')}</h3>
      <ul>{configurations.map(({ kind, source, detail }, index) => <li key={`${source.path}:${source.line}:${kind}:${index}`}>
        {t(CONFIGURATION_LABELS[kind] ?? 'Project configuration')} <SourceLink projectId={projectId} source={source} onOpen={onOpen} />
        {detail && <div><code>{detail}</code></div>}
      </li>)}</ul>
    </div>}
    {(unverified.length > 0 || !!unverifiedFiles?.length) && <div>
      <h3>{t('Unverified')}</h3>
      <ul className="project-analysis-note">
        {unverified.map(item => UNVERIFIED_LABELS[item] && <li key={item}>{t(UNVERIFIED_LABELS[item])}</li>)}
        {unverifiedFiles?.map(path => <li key={path}>{t('Could not verify configuration in')} <code>{path}</code></li>)}
      </ul>
    </div>}
  </section>;
}
