"""
MongoDB-backed database adapter that mirrors the FinanceDatabase API used by
the existing server.py. This keeps the data layer interface (find_all,
find_one, insert_one, update_one, delete_one, delete_many) unchanged while
storing all data in MongoDB.
"""
import os
import logging
from typing import List, Dict, Any, Optional
from motor.motor_asyncio import AsyncIOMotorClient

logger = logging.getLogger(__name__)


class FinanceDatabase:
    def __init__(self, mongo_url: str = None, db_name: str = None, **kwargs):
        mongo_url = mongo_url or os.environ['MONGO_URL']
        db_name = db_name or os.environ['DB_NAME']
        self.client = AsyncIOMotorClient(mongo_url)
        self.db = self.client[db_name]
        logger.info(f"Connected to MongoDB: {db_name}")

    def collection(self, name: str):
        return self.db[name]

    async def find_all(self, collection: str, limit: int = 10000) -> List[Dict]:
        cur = self.collection(collection).find({}, {"_id": 0}).limit(limit)
        return await cur.to_list(length=limit)

    async def find_one(self, collection: str, query: Dict) -> Optional[Dict]:
        return await self.collection(collection).find_one(query, {"_id": 0})

    async def find(self, collection: str, query: Dict) -> List[Dict]:
        cur = self.collection(collection).find(query, {"_id": 0})
        return await cur.to_list(length=10000)

    async def insert_one(self, collection: str, document: Dict):
        # Strip mongo's _id if present in the doc, never store it
        doc = {k: v for k, v in document.items() if k != '_id'}
        await self.collection(collection).insert_one(doc)

    async def update_one(self, collection: str, query: Dict, update: Dict):
        if '$set' in update:
            update_doc = update
        else:
            update_doc = {'$set': update}
        # Remove _id from $set if present
        if '$set' in update_doc and '_id' in update_doc['$set']:
            update_doc['$set'] = {k: v for k, v in update_doc['$set'].items() if k != '_id'}
        await self.collection(collection).update_one(query, update_doc)

    async def delete_one(self, collection: str, query: Dict):
        await self.collection(collection).delete_one(query)

    async def delete_many(self, collection: str, query: Dict = None):
        await self.collection(collection).delete_many(query or {})

    async def upsert_one(self, collection: str, query: Dict, document: Dict):
        doc = {k: v for k, v in document.items() if k != '_id'}
        await self.collection(collection).update_one(query, {'$set': doc}, upsert=True)
