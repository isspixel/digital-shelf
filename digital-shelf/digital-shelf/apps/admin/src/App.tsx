import { useEffect } from 'react';
import { Page } from './components/Shell';
import { Toaster } from './components/ui';
import { useRoute } from './lib/router';
import { useSession } from './lib/session';
import { SignIn } from './pages/SignIn';
import { Overview } from './pages/Overview';
import { Companies } from './pages/Companies';
import { Products } from './pages/Products';
import { Shelves } from './pages/Shelves';
import { Displays } from './pages/Displays';
import { Pricing } from './pages/Pricing';
import { Promotions } from './pages/Promotions';
import { Monitoring } from './pages/Monitoring';
import { Activity } from './pages/Activity';
import { Team } from './pages/Team';
import { Settings } from './pages/Settings';

export function App() {
  const { route, params } = useRoute();
  const session = useSession();

  useEffect(() => {
    if (!window.location.hash) window.location.hash = '#/overview';
  }, []);

  if (!session) {
    return (
      <>
        <SignIn />
        <Toaster />
      </>
    );
  }

  const page = {
    overview: <Overview />,
    companies: <Companies />,
    products: <Products />,
    shelves: <Shelves />,
    displays: <Displays selectedId={params.get('d')} />,
    pricing: <Pricing />,
    promotions: <Promotions />,
    monitoring: <Monitoring />,
    activity: <Activity />,
    team: <Team />,
    settings: <Settings />,
  }[route];

  return (
    <>
      <Page route={route}>{page}</Page>
      <Toaster />
    </>
  );
}
