import React, {useEffect, useState} from 'react';
import type {GetServerSideProps} from 'next';
import Head from 'next/head';
import {useRouter} from 'next/router';
import Widget from '../components/Widget';

// The launcher and existing embeds use this route with a token or account ID.
// A visit without either has no chat to render.
export const getServerSideProps: GetServerSideProps = async ({query}) => {
  const token = query.token || query.accountId;
  if (typeof token !== 'string' || !token.trim()) return {notFound: true};
  return {props: {}};
};

export default function Home() {
  const {query} = useRouter();
  const token = query.token || query.accountId;
  // The chat uses browser APIs. Render the spinner until hydration completes.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <>
      <Head>
        <title>{query.title || 'Welcome'}</title>
        <link rel="icon" href="/favicon.ico" />
        <base target="_parent _blank"></base>
        <meta name="viewport" content="initial-scale=1.0, width=device-width" />
      </Head>

      {token && mounted ? (
        <Widget config={query} />
      ) : (
        <div className="InitialChatLoading">
          <div
            role="status"
            aria-label="Loading chat"
            className="InitialChatSpinner"
          />
        </div>
      )}
    </>
  );
}
