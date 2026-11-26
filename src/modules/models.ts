export type Master = {
  id: number;
  kind: "company" | "warehouse" | "vehicle" | "role" | "stockist";
  name: string;
  company_id: number | null;
  active: number;
  company_name?: string;
};
export type Customer = {
  id: number;
  name: string;
  code: string;
  address: string;
  phone: string;
  zone: string;
  route: string;
  company_id: number | null;
  stockist_id: number | null;
  company_name?: string;
  stockist_name?: string;
  sector: string;
  town: string;
  dealer_category: string;
  shop_category: string;
  visit_frequency: string;
  latitude: number | null;
  longitude: number | null;
  active: number;
};
export type Employee = {
  id: number;
  name: string;
  username: string;
  role: "admin" | "sales";
  active: number;
  employee_role_id: number | null;
  employee_role?: string;
};
export type Catalog = {
  masters: Master[];
  customers: Customer[];
  users: Employee[];
};
export type RouteStop = {
  customer_id: number;
  duration: number;
  priority: "low" | "normal" | "high";
};
export type RouteRecord = {
  id?: number;
  name: string;
  code: string;
  company_id: number;
  warehouse_id: number | null;
  vehicle_id: number | null;
  role_id: number;
  user_id: number;
  valid_from: string;
  valid_to: string;
  active: boolean | number;
  frequency: "daily" | "weekly";
  weekdays: number[];
  start_time: string;
  version: number;
  customers: RouteStop[];
  company_name?: string;
  warehouse_name?: string;
  vehicle_name?: string;
  assignee?: string;
  role_name?: string;
  customer_count?: number;
};
export type ProgressPlan = {
  id: number;
  name: string;
  scheduled_date: string;
  assignee: string;
  status: string;
  total: number;
  visited: number;
  pending: number;
  missed: number;
  zero_sales: number;
};
export type ProgressStop = {
  id: number;
  plan_id: number;
  name: string;
  code: string;
  address: string;
  phone: string;
  plan_name: string;
  assignee: string;
  status: string;
  notes: string;
  scheduled_time: string;
  duration: number;
  priority: string;
  updated_at: string | null;
  sales_cents: number;
  unplanned: number;
};
export type ProgressData = {
  date: string;
  plans: ProgressPlan[];
  stops: ProgressStop[];
};
export type DashboardData = ProgressData & {
  counts: {
    routes: number;
    activeRoutes: number;
    customers: number;
    salesUsers: number;
    todayRoutes: number;
    pendingVisits: number;
  };
};
