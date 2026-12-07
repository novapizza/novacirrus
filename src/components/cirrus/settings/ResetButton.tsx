import { Icon } from "@/components/nova/Icon";
import { ICON_BUTTON } from "@/components/nova/button-classes";

/** The framed rotate-back button a row gets once it differs from its
 *  default, left of its control (Nova › Settings › Controls). `what` names
 *  the setting for screen readers. */
export function ResetButton({ onClick, what }: { onClick: () => void; what: string }) {
  return (
    <button type="button" onClick={onClick} data-tip="Reset" aria-label={`Reset ${what}`} className={ICON_BUTTON}>
      <Icon name="reset" className="text-[16px]" />
    </button>
  );
}
