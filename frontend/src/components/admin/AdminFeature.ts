import type { ComponentType } from 'react';

export interface AdminFeatureContext {
  permissions: string[];
  allowedPaths: string[];
  search: string;
}

export interface AdminFeature {
  path: string;
  label: string;
  title: string;
  uc?: string;
  permissions: readonly string[];
  Content: ComponentType<AdminFeatureContext>;
}
