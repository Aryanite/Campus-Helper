export const PRIVACY_POLICY = {
  title: 'Privacy Policy',
  lastUpdated: 'September 2026',
  sections: [
    {
      heading: '1. No Personal Data Collection',
      content:
        'Free Period does not require user accounts, email addresses, phone numbers, or institutional passwords. We do not track, profile, or sell personal student identity data.',
    },
    {
      heading: '2. Client-Side Preferences & Local Storage',
      content:
        'The browser saves your selected section on your device. When you view its timetable, the app sends the section identifier to the Free Period server to look up the schedule.',
    },
    {
      heading: '3. EduPage Session Handling',
      content:
        'Timetable requests are proxied through our backend service using standard, anonymous guest sessions established with the university EduPage portal. No private user session tokens or personal credentials are required or intercepted.',
    },
    {
      heading: '4. Analytics & Cookies',
      content:
        'Free Period operates zero third-party advertising cookies, zero social tracking pixels, and zero cross-site monitoring scripts. Diagnostic logs are strictly ephemeral and anonymized for uptime monitoring.',
    },
  ],
};
