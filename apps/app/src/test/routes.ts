import ApplicationsScreen from '../app/applications';
import ApplyScreen from '../app/apply/[id]';
import ProfileScreen from '../app/profile';
import SearchProfilesScreen from '../app/search-profiles';
import WatchedCompaniesScreen from '../app/watched-companies';
import RootLayout from '../app/_layout';
import Index from '../app/index';
import MatchScreen from '../app/matches/[id]';
import MatchesScreen from '../app/matches/index';

// Every real screen, plus stand-ins for routes whose screens aren't built yet.
export const appRoutes = {
  _layout: RootLayout,
  index: Index,
  'matches/index': MatchesScreen,
  'matches/[id]': MatchScreen,
  'apply/[id]': ApplyScreen,
  applications: ApplicationsScreen,
  'search-profiles': SearchProfilesScreen,
  'watched-companies': WatchedCompaniesScreen,
  profile: ProfileScreen,
  settings: () => null,
};
