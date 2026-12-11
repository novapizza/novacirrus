import { Outlet, createRootRoute, Link, useRouter } from "@tanstack/react-router";
import { ToastHost } from "@/components/nova/Toast";
import { TooltipLayer } from "@/components/nova/TooltipLayer";
import { Icon } from "@/components/nova/Icon";
import { ACCENT_BUTTON } from "@/components/nova/button-classes";
import { useNativeFocus } from "@/hooks/use-native-focus";
import { useInterfaceSizeKeys } from "@/lib/cirrus/interface-size";
import { errText } from "@/lib/cirrus/errors";

export const Route = createRootRoute({
  component: Root,
  notFoundComponent: NotFound,
  errorComponent: ErrorView,
});

function Root() {
  useNativeFocus();
  useInterfaceSizeKeys();
  return (
    <>
      <Outlet />
      <ToastHost />
      <TooltipLayer />
    </>
  );
}

/** Nova's empty state, centred in the window. */
function Empty({ title, body, action }: { title: string; body?: string; action: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 bg-content px-4 text-center" data-tauri-drag-region>
      <Icon name="warning" className="text-[24px] text-fg-tertiary" />
      <p className="text-xs font-medium text-fg-secondary">{title}</p>
      {body && <p className="max-w-md text-xs text-fg-secondary">{body}</p>}
      <div className="mt-2">{action}</div>
    </div>
  );
}

function NotFound() {
  return (
    <Empty title="Page not found" action={<Link to="/" className={ACCENT_BUTTON}>Back to files</Link>} />
  );
}

function ErrorView({ error, reset }: { error: unknown; reset: () => void }) {
  const router = useRouter();
  console.error(error);
  return (
    <Empty
      title="Something went wrong"
      body={errText(error)}
      action={
        <button
          type="button"
          onClick={() => {
            router.invalidate();
            reset();
          }}
          className={ACCENT_BUTTON}
        >
          Try again
        </button>
      }
    />
  );
}
