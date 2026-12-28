import { Link } from 'react-router-dom';
import BuiltBy from './BuiltBy';

const linkClass = 'font-semibold text-blue-500 hover:underline';
const sectionClass = 'rounded-lg border border-zinc-200 dark:border-zinc-800 p-4';

// /privacy — a plain description of what the app stores and where it goes.
// Keep this in step with the code: it describes behaviour, it is not legal text.
function Privacy() {
  return (
    <div className='mx-auto flex w-full max-w-[600px] flex-col gap-4 px-4 py-6 text-sm text-zinc-900 dark:text-gray-100'>
      <h1 className='text-xl font-bold'>Privacy</h1>
      <p className='text-zinc-500 dark:text-zinc-400'>
        SastaGram is a portfolio project, not a commercial service. This page describes, in plain
        words, what the app stores and where it is sent.
      </p>

      <section className={sectionClass}>
        <h2 className='mb-2 font-semibold'>What is stored</h2>
        <ul className='flex list-disc flex-col gap-1.5 pl-5'>
          <li>Your username, email address and a one-way hash of your password.</li>
          <li>
            What you add: profile photo and bio, posts, stories, comments, likes, poll votes, who
            you follow or block, messages and notifications.
          </li>
          <li>If you turn on push notifications, the address your browser gives for them.</li>
        </ul>
        <p className='mt-3'>
          Posts from a public account can be seen by anyone, including people who are not logged
          in and programs that use the public API. Posts from a private account are shown to its
          approved followers only.
        </p>
      </section>

      <section className={sectionClass}>
        <h2 className='mb-2 font-semibold'>In your browser</h2>
        <p>
          One cookie keeps you logged in for a day. Your browser&apos;s local storage holds a
          copy of your profile and follow lists so the app opens quickly, your light or dark
          theme, and your recent searches. There are no advertising or analytics trackers.
        </p>
      </section>

      <section className={sectionClass}>
        <h2 className='mb-2 font-semibold'>Other services</h2>
        <ul className='flex list-disc flex-col gap-1.5 pl-5'>
          <li>Photos and videos are stored with Cloudinary.</li>
          <li>Everything else is kept in a MongoDB database.</li>
          <li>
            When the AI features are switched on, Google&apos;s Gemini API receives the photo you
            ask captions for, photos you post and their captions (to describe them for screen
            readers and search), comment text (to flag hurtful comments), search text, and the
            recent messages of a chat when you ask for reply suggestions.
          </li>
        </ul>
      </section>

      <section className={sectionClass}>
        <h2 className='mb-2 font-semibold'>Deleting your data</h2>
        <p>
          <Link to='/settings' className={linkClass}>
            Settings
          </Link>{' '}
          has a &quot;Delete account&quot; button. It removes your profile, posts, comments, likes,
          follows, messages and notifications from the database straight away.
        </p>
      </section>

      <section className={sectionClass}>
        <h2 className='mb-2 font-semibold'>The demo account</h2>
        <p>
          &quot;Try the demo&quot; logs you in to one account that every visitor shares. Do not
          put anything personal there: other visitors using the demo at the same time can see it,
          and it is wiped whenever the next visitor starts the demo.
        </p>
      </section>

      <p className='text-zinc-500 dark:text-zinc-400'>
        Questions:{' '}
        <a href='https://mohitpatel.org' target='_blank' rel='noopener noreferrer' className={linkClass}>
          mohitpatel.org
        </a>
      </p>
      <BuiltBy className='text-center text-xs' />
    </div>
  );
}

export default Privacy;
