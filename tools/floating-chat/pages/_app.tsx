import Head from 'next/head';
import '../styles/global.css';
import '../styles/emoji.css';
import 'tippy.js/dist/tippy.css';

export default function App({Component, pageProps}) {
  return (
    <>
      <Head>
        <link rel="license" href="/licenses/LICENSE" />
        <link rel="describedby" href="/licenses/NOTICE" />
        <link rel="describedby" href="/licenses/THIRD_PARTY_NOTICES.md" />
      </Head>
      <Component {...pageProps} />
    </>
  );
}
