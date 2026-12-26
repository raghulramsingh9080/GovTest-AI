export type PortalType = 'demo' | 'external';
export type SeverityLevel = 'Critical' | 'High' | 'Medium' | 'Low';
export type DefectStatus = 'Open' | 'Investigating' | 'Resolved' | 'Retest Passed';
export type TestModule =
  | 'availability'
  | 'links'
  | 'forms'
  | 'submission'
  | 'payment'
  | 'performance'
  | 'compatibility';
export type TestStatus = 'passed' | 'failed' | 'warning';
export type ViewportMode = 'desktop' | 'mobile' | 'both';

export interface Portal {
  id: number;
  name: string;
  department: string;
  base_url: string;
  portal_type: PortalType;
  environment: string;
  check_interval_min: number;
  is_active: number;
  last_checked_at: string | null;
  last_status_code: number | null;
  availability_pct: number;
  avg_load_ms: number;
  created_at: string;
}

export interface Schedule {
  id: number;
  portal_id: number;
  portal_name?: string;
  name: string;
  interval_minutes: number;
  enabled: number;
  viewport: ViewportMode;
  check_links: number;
  check_forms: number;
  check_submissions: number;
  check_payments: number;
  check_performance: number;
  check_compatibility: number;
  last_run_at: string | null;
  next_run_at: string | null;
}

export interface TestRun {
  id: number;
  portal_id: number;
  portal_name?: string;
  trigger_type: 'manual' | 'scheduled' | 'retest';
  viewport: ViewportMode;
  started_at: string;
  completed_at: string | null;
  duration_ms: number;
  status: 'running' | 'completed' | 'failed';
  total_checks: number;
  passed_checks: number;
  failed_checks: number;
  warning_checks: number;
  avg_load_ms: number;
  summary: string | null;
}

export interface TestResult {
  id: number;
  run_id: number;
  portal_id: number;
  module: TestModule;
  test_name: string;
  target_url: string;
  status: TestStatus;
  http_status: number | null;
  response_ms: number;
  viewport: 'desktop' | 'mobile';
  expected_result: string;
  actual_result: string;
  defect_id: string | null;
  executed_at: string;
}

export interface Defect {
  id: string;
  fingerprint: string;
  portal_id: number;
  portal_name?: string;
  run_id: number;
  title: string;
  category: string;
  module: TestModule;
  affected_url: string;
  expected_result: string;
  actual_result: string;
  severity: SeverityLevel;
  status: DefectStatus;
  screenshot_url: string;
  technical_log: string;
  possible_cause: string;
  recommended_action: string;
  ai_summary: string | null;
  ai_category: string | null;
  ai_root_cause: string | null;
  ai_fix_steps: string | null;
  ai_analyzed_at: string | null;
  occurrence_count: number;
  first_seen_at: string;
  last_seen_at: string;
}

export interface AlertItem {
  id: number;
  defect_id: string | null;
  portal_id: number;
  portal_name?: string;
  severity: SeverityLevel;
  channel: 'email' | 'dashboard';
  recipient: string;
  subject: string;
  message: string;
  status: 'sent' | 'acknowledged';
  created_at: string;
}

export interface DemoDefectConfig {
  broken_nav_link: boolean;
  invalid_email_accepted: boolean;
  missing_mandatory_validation: boolean;
  failed_submission_500: boolean;
  simulated_payment_failure: boolean;
  slow_contact_page: boolean;
  mobile_overflow_defect: boolean;
  updated_at: string;
}

export interface DashboardMetrics {
  total_tests_executed: number;
  passed_tests: number;
  failed_tests: number;
  warning_tests: number;
  success_rate_pct: number;
  open_defects: number;
  critical_defects: number;
  high_defects: number;
  resolved_defects: number;
  avg_availability_pct: number;
  avg_load_ms: number;
  monitored_portals: number;
  unacknowledged_alerts: number;
  runs_history: Array<{
    run_id: number;
    label: string;
    passed: number;
    failed: number;
    warning: number;
    avg_load_ms: number;
    started_at: string;
  }>;
  severity_breakdown: Array<{ severity: SeverityLevel; count: number }>;
  module_breakdown: Array<{ module: TestModule; passed: number; failed: number }>;
  recent_alerts: AlertItem[];
  recent_defects: Defect[];
}

export interface BatchAiAnalysisResult {
  executive_summary: string;
  citizen_impact: string;
  clusters: Array<{
    cluster_name: string;
    defect_ids: string[];
    shared_cause: string;
    priority: 'Immediate' | 'High' | 'Standard';
    recommended_investigation: string;
  }>;
  top_next_actions: string[];
  analyzed_at: string;
}

export interface DemoCitizen {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  national_id: string;
  address: string;
  created_at: string;
}

export interface DemoApplication {
  id: number;
  tracking_id: string;
  citizen_name: string;
  email: string;
  certificate_type: string;
  purpose: string;
  status: string;
  fee_amount: number;
  payment_status: string;
  created_at: string;
}

export interface DemoPayment {
  id: number;
  receipt_id: string;
  tracking_id: string;
  amount: number;
  method: string;
  status: string;
  created_at: string;
}
