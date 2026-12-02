import { useUserRole } from "@/contexts/UserRoleContext";
import BuyerNotificationsView from "@/components/notifications/BuyerNotificationsView";
import SellerNotificationsView from "@/components/notifications/SellerNotificationsView";

/**
 * /notifications: one route, two pages (buyer-five fixes, 2026-12-02). The side the account is on decides: the buyer
 * side shows buyer + account notices in the buyer's own design (BuyerShell, coral), the seller side seller + account
 * notices in the seller dashboard, as before. Each row's audience is set by the database
 * (`admin.notification_audience`), so a dual-role account never sees the other side's notices here.
 */
const Notifications = () => {
  const { role } = useUserRole();
  return role === "seller" ? <SellerNotificationsView /> : <BuyerNotificationsView />;
};

export default Notifications;
