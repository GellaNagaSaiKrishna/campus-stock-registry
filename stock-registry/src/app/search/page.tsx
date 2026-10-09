'use client';

import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

export default function SearchPage() {
  const searchParams = useSearchParams();
  const q = searchParams?.get('q') || '';
  
  const [stock, setStock] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [users] = useState([
    { id: 'usr-anvit', label: 'Anvit Aggarwal' },
    { id: 'usr-eshaan', label: 'Eshaan Jaiswal' },
    { id: 'usr-sai', label: 'Sai Krishna' },
    { id: 'usr-divyansh', label: 'Divyansh Sharma' },
  ]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function searchAll() {
      setLoading(true);
      try {
        const [stockRes, deptRes] = await Promise.all([
          fetch('/api/stock'),
          fetch('/api/modules')
        ]);
        const stockData = await stockRes.json();
        const deptData = await deptRes.json();
        
        setStock(stockData);
        setDepartments(deptData);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    searchAll();
  }, []);

  const lowerQ = q.toLowerCase();
  const matchedStock = stock.filter(item => 
    item.name.toLowerCase().includes(lowerQ) || item.sku.toLowerCase().includes(lowerQ)
  );
  const matchedDepts = departments.filter(dept => 
    dept.name.toLowerCase().includes(lowerQ) || dept.areaCode.toLowerCase().includes(lowerQ)
  );
  const matchedUsers = users.filter(user => 
    user.label.toLowerCase().includes(lowerQ)
  );

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Search Results for "{q}"</h1>
      
      {loading ? (
        <p className="text-gray-500">Searching...</p>
      ) : (
        <div className="space-y-8">
          <section>
            <h2 className="text-lg font-semibold border-b pb-2 mb-4">Stock Items ({matchedStock.length})</h2>
            {matchedStock.length === 0 ? (
              <p className="text-sm text-gray-500">No stock found.</p>
            ) : (
              <ul className="space-y-2">
                {matchedStock.map(item => (
                  <li key={item.id} className="text-sm p-3 border rounded hover:bg-gray-50">
                    <Link href={`/stock/${item.id}`} className="flex justify-between items-center text-blue-600 font-medium">
                      <span>{item.name} <span className="text-gray-400 font-normal">({item.sku})</span></span>
                      <span className="text-gray-500">Stock: {item.currentStock}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 className="text-lg font-semibold border-b pb-2 mb-4">Departments ({matchedDepts.length})</h2>
            {matchedDepts.length === 0 ? (
              <p className="text-sm text-gray-500">No departments found.</p>
            ) : (
              <ul className="space-y-2">
                {matchedDepts.map(dept => (
                  <li key={dept.id} className="text-sm p-3 border rounded hover:bg-gray-50">
                    <Link href={`/modules`} className="flex justify-between items-center text-blue-600 font-medium">
                      <span>{dept.name} <span className="text-gray-400 font-normal">({dept.areaCode})</span></span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 className="text-lg font-semibold border-b pb-2 mb-4">People ({matchedUsers.length})</h2>
            {matchedUsers.length === 0 ? (
              <p className="text-sm text-gray-500">No people found.</p>
            ) : (
              <ul className="space-y-2">
                {matchedUsers.map(user => (
                  <li key={user.id} className="text-sm p-3 border rounded hover:bg-gray-50">
                    <Link href={`/permissions`} className="flex justify-between items-center text-blue-600 font-medium">
                      <span>{user.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
