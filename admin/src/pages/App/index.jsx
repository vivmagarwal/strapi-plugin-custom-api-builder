import React from 'react';
import { Routes, Route } from 'react-router-dom';
import { Page } from '@strapi/strapi/admin';
import { PERMISSIONS } from '../../permissions';
import ListPage from '../ListPage/index.jsx';
import EditPage from '../EditPage/index.jsx';

// Routes under /admin/plugins/custom-api
const App = () => (
  <Page.Protect permissions={PERMISSIONS.read}>
    <Routes>
      <Route index element={<ListPage />} />
      <Route path="create" element={<EditPage />} />
      <Route path=":id" element={<EditPage />} />
      <Route path="*" element={<Page.Error />} />
    </Routes>
  </Page.Protect>
);

export default App;
