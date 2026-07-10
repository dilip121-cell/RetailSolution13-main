import React from 'react';
import { AppWrapper } from '../App';
import { CustomerDataTab } from './BillingApp';

const CustomerDataApp = ({ onBack, isDarkMode, toggleTheme }) => {
  return (
    <AppWrapper appId="customers" onBack={onBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme}>
      <div data-testid="customer-data-app">
        <CustomerDataTab isDarkMode={isDarkMode} />
      </div>
    </AppWrapper>
  );
};

export default CustomerDataApp;
