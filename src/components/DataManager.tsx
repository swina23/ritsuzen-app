import React, { useState } from 'react';
import StatusMessage from './data-manager/StatusMessage';
import StorageInfo from './data-manager/StorageInfo';
import DataExportSection from './data-manager/DataExportSection';
import DataImportSection from './data-manager/DataImportSection';
import ParticipantMasterSection from './data-manager/ParticipantMasterSection';
import CompetitionHistorySection from './data-manager/CompetitionHistorySection';

const DataManager: React.FC = () => {
  const [importStatus, setImportStatus] = useState<string>('');
  const [mastersVersion, setMastersVersion] = useState(0);
  
  const handleStatusUpdate = (message: string) => {
    setImportStatus(message);
    setTimeout(() => setImportStatus(''), 3000);
  };
  
  const handleMastersUpdated = () => {
    // 値を変えてマスター一覧に再読み込みさせる
    setMastersVersion(version => version + 1);
  };


  return (
    <div className="data-manager">
      <h2>データ管理</h2>
      
      <StorageInfo />
      
      <DataExportSection 
        onStatusUpdate={handleStatusUpdate}
      />
      
      <DataImportSection 
        onStatusUpdate={handleStatusUpdate}
        onMastersUpdated={handleMastersUpdated}
      />
      
      <StatusMessage message={importStatus} />
      
      <ParticipantMasterSection
        mastersVersion={mastersVersion}
        onStatusUpdate={handleStatusUpdate}
      />
      
      <CompetitionHistorySection
        onStatusUpdate={handleStatusUpdate}
      />
    </div>
  );
};

export default DataManager;