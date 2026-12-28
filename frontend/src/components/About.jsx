import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import BuiltBy from './BuiltBy';

const linkClass = 'font-semibold text-blue-500 hover:underline';
const sectionClass = 'rounded-lg border border-zinc-200 dark:border-zinc-800 p-4';

// /about — what this site is, who built it and where to look next.
function About() {
  const { user } = useSelector((store) => store.auth);

  return (
    <div className='mx-auto flex w-full max-w-[600px] flex-col gap-4 px-4 py-6 text-sm text-zinc-900 dark:text-gray-100'>
      <h1 className='text-xl font-bold'>About SastaGram</h1>

      <section className={sectionClass}>
        <p>
          SastaGram is a small photo and video sharing app in the style of Instagram. It is a
          portfolio project, built and run by one developer, and not a commercial service.
        </p>
        <p className='mt-3'>
          You can post photos and videos with captions, polls and hashtags, share stories that
          disappear after 24 hours, follow people, keep your account private, chat one to one or
          in groups, and get notifications as things happen.
        </p>
      </section>

      <section className={sectionClass}>
        <h2 className='mb-2 font-semibold'>Sample accounts</h2>
        <p>
          Accounts whose bio says &quot;Sample account&quot; are fictional. They exist so that the
          demo has something to show, and nobody reads messages sent to them.
          {!user && (
            <>
              {' '}
              You can look around without signing up: choose &quot;Try the demo&quot; on the{' '}
              <Link to='/login' className={linkClass}>
                log in page
              </Link>
              .
            </>
          )}
        </p>
      </section>

      <section className={sectionClass}>
        <h2 className='mb-2 font-semibold'>More</h2>
        <ul className='flex flex-col gap-2'>
          <li>
            <a
              href='https://github.com/moohiit/sastagram'
              target='_blank'
              rel='noopener noreferrer'
              className={linkClass}
            >
              Source code on GitHub
            </a>
          </li>
          <li>
            <a href='/api/public/docs' className={linkClass}>
              Public read-only API
            </a>
          </li>
          <li>
            <Link to='/privacy' className={linkClass}>
              Privacy
            </Link>
          </li>
        </ul>
      </section>

      <BuiltBy className='text-center text-xs' />
    </div>
  );
}

export default About;
