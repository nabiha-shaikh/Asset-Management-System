import { useAuth } from './Shell.jsx';
import { Card } from './ui.jsx';

const LABEL = { ADMIN: 'administrator', CONTROLLER: 'controller' };

/**
 * Hides a data entry form from anyone whose role would be rejected by the API.
 *
 * The server is still the thing that enforces this. Hiding the form only means
 * a viewer is not shown a screen that would fail the moment they pressed save.
 */
export function WriteGuard({ roles = ['ADMIN', 'CONTROLLER'], title = 'Read only', children }) {
    const { user } = useAuth();
    if (user && roles.includes(user.role)) return children;

    const allowed = roles.map((r) => LABEL[r] || r.toLowerCase()).join(' or an ');

    return (
        <Card title={title} sub="Your account cannot make changes here">
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.6 }}>
                You can read every report on this screen and export it, but only an {allowed} can add or change
                records. Ask them to make the entry, then reload the page.
            </p>
        </Card>
    );
}