import type {Route} from './+types/people.$id';
import {Masthead} from '@/components/editorial/masthead';
import {FirstPickSection} from '@/components/editorial/first-pick-section';
import {PersonAwardHistory} from '@/components/editorial/person-award-history';
import {PersonCreditRow} from '@/components/editorial/person-credit-row';
import {PersonTimeline} from '@/components/editorial/person-timeline';
import {PersonPortrait} from '@/components/editorial/person-portrait';
import {SiteFooter} from '@/components/editorial/site-footer';
import {getLocaleFromRequest, type Locale} from '@/lib/locale';
import {loadApiJson} from '@/lib/api';
import type {PersonData} from '@/lib/api-types';
import {personFirstPick} from '@/lib/first-pick';
import {
  awardRecord,
  personalAwardRecords,
  yearGroupedSlugs,
  type PersonalAwardRecord,
} from '@/lib/person-award-records';
import {personDetailMeta} from '@/lib/person-detail-meta';

function PersonalRecordLine({record}: {record: PersonalAwardRecord}) {
  return (
    <p className="mt-1 font-label text-xs text-ink-muted break-keep wrap-anywhere">
      {record.slug ? (
        <a href={`/awards/${record.slug}`} className="text-ink-muted">
          {record.organization} {record.category}
        </a>
      ) : (
        `${record.organization} ${record.category}`
      )}{' '}
      {record.won > 0 && (
        <span className="whitespace-nowrap">
          <span className="font-bold text-brand">{record.won}</span>受賞
        </span>
      )}
      {record.won > 0 && record.won < record.nominated && ' / '}
      {record.won < record.nominated && (
        <span className="whitespace-nowrap">{record.nominated}ノミネート</span>
      )}
    </p>
  );
}

export function meta({loaderData}: Route.MetaArgs): Route.MetaDescriptors {
  const {person, locale} = loaderData as {
    person: PersonData;
    locale?: Locale;
  };

  return personDetailMeta(person, locale);
}

export async function loader({context, request, params}: Route.LoaderArgs) {
  const locale = getLocaleFromRequest(request);

  const person = await loadApiJson<PersonData>(
    context,
    `/people/${params.id}?locale=${locale}`,
    {label: 'person', signal: request.signal},
  );
  return {person, locale};
}

export default function PersonPage({loaderData}: Route.ComponentProps) {
  const {person} = loaderData as {person: PersonData};
  const locale = 'ja';
  const {won, nominated} = awardRecord(person);
  const personalRecords = personalAwardRecords(person);
  const firstPick = personFirstPick(person.credits);

  return (
    <div className="min-h-screen bg-paper text-ink">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <Masthead locale={locale} />

        <div className="mb-8 flex items-start gap-4">
          <PersonPortrait
            name={person.name}
            profilePath={person.profilePath}
            displaySize="w342"
            className="w-24 shrink-0 md:w-32"
          />
          <div>
            <h1 className="mb-2 font-display text-2xl font-bold break-keep wrap-anywhere md:text-3xl">
              {person.name}
            </h1>
            <p className="font-label text-xs text-ink-muted">
              {person.name === person.originalName
                ? `参加作 ${person.credits.length} 本`
                : `${person.originalName} 参加作 ${person.credits.length} 本`}
            </p>
            {nominated > 0 && (
              <p className="mt-1 font-label text-xs text-ink-muted">
                <span className="whitespace-nowrap">参加作の</span>
                {won > 0 && (
                  <>
                    <span className="whitespace-nowrap">
                      受賞 <span className="font-bold text-brand">{won}</span>本
                    </span>{' '}
                    /{' '}
                  </>
                )}
                <span className="whitespace-nowrap">
                  ノミネート {nominated}本
                </span>
              </p>
            )}
            {personalRecords.slice(0, 3).map(record => (
              <PersonalRecordLine
                key={`${record.organization} ${record.category}`}
                record={record}
              />
            ))}
            {personalRecords.length > 3 && (
              <details className="mt-1">
                <summary className="cursor-pointer font-label text-xs text-ink-muted">
                  ほか{personalRecords.length - 3}部門
                </summary>
                {personalRecords.slice(3).map(record => (
                  <PersonalRecordLine
                    key={`${record.organization} ${record.category}`}
                    record={record}
                  />
                ))}
              </details>
            )}
          </div>
        </div>

        {firstPick && <FirstPickSection picks={[firstPick]} />}

        {personalRecords.length > 0 && (
          <section className="mb-8">
            <p className="mb-2 font-label text-xs text-ink-muted">受賞歴</p>
            <PersonAwardHistory credits={person.credits} />
          </section>
        )}

        {person.collaborators.length > 0 && (
          <section className="mb-8">
            <h2 className="mb-1 font-label text-xs text-ink-muted">
              よく組む人
            </h2>
            {person.collaborators.map(collaborator => (
              <a
                key={collaborator.uid}
                href={`/people/${collaborator.uid}`}
                className="flex items-baseline gap-3 py-2 border-t-2 border-ink no-underline text-ink">
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="font-display font-extrabold text-sm leading-none">
                    {collaborator.name}
                  </span>
                  {collaborator.sampleMovieTitle && (
                    <span className="font-label text-[10px] text-ink-muted break-words">
                      『{collaborator.sampleMovieTitle}』ほか
                    </span>
                  )}
                </span>
                <span className="font-label text-xs text-ink-muted shrink-0 tabular-nums">
                  {collaborator.sharedMovieCount}本
                </span>
              </a>
            ))}
          </section>
        )}

        <PersonTimeline
          credits={person.credits}
          yearGroupedSlugs={yearGroupedSlugs(person)}
        />

        <div>
          {person.credits.map(credit => (
            <PersonCreditRow
              key={credit.movieUid}
              credit={credit}
              legend={person.awards}
            />
          ))}
        </div>

        <SiteFooter locale={locale} />
      </div>
    </div>
  );
}

export {type PersonData} from '@/lib/api-types';
