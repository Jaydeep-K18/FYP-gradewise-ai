import { Link } from 'react-router-dom';
import { PageContainer } from '@/components/layout/common';
import { buttonClasses } from '@/components/ui/Button';

export function NotFoundPage() {
  return (
    <PageContainer>
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="text-sm font-semibold text-accent">404</p>
        <h1 className="mt-2 text-2xl font-semibold text-fg">Page not found</h1>
        <p className="mt-2 text-sm text-fg-muted">
          That page does not exist, or it belongs to another account.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Link to="/" className={buttonClasses('primary')}>
            Go to dashboard
          </Link>
          <Link to="/assessments" className={buttonClasses('secondary')}>
            View assessments
          </Link>
        </div>
      </div>
    </PageContainer>
  );
}
