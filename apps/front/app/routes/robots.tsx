import {SITE_URL} from '@/lib/meta';

const SITE_DISALLOWS = ['/admin', '/search', '/connect', '/__manifest'];

const OG_IMAGE_CRAWLERS = ['AhrefsBot', 'ExaSearchBot-Images'];

const OG_IMAGE_DISALLOWS = ['/og/', '/quiz/poster.png'];

const disallowLines = (paths: string[]) =>
  paths.map(path => `Disallow: ${path}`).join('\n');

const ROBOTS_TXT = `User-agent: *
Content-Signal: ai-train=yes, search=yes, ai-input=yes
Allow: /
${disallowLines(SITE_DISALLOWS)}

${OG_IMAGE_CRAWLERS.map(name => `User-agent: ${name}`).join('\n')}
Allow: /
${disallowLines([...SITE_DISALLOWS, ...OG_IMAGE_DISALLOWS])}

Sitemap: ${SITE_URL}/sitemap.xml
`;

export function loader() {
  return new Response(ROBOTS_TXT, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
}
