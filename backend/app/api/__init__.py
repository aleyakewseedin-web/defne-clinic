from fastapi import APIRouter
from app.api.auth import router as auth_router
from app.api.services import router as services_router
from app.api.schedule import router as schedule_router
from app.api.slots import router as slots_router
from app.api.bookings import router as bookings_router
from app.api.users import router as users_router
from app.api.queue import router as queue_router
from app.api.staff import staff_router, reports_router

api_router = APIRouter()
api_router.include_router(auth_router)
api_router.include_router(services_router)
api_router.include_router(schedule_router)
api_router.include_router(slots_router)
api_router.include_router(bookings_router)
api_router.include_router(users_router)
api_router.include_router(queue_router)
api_router.include_router(staff_router)
api_router.include_router(reports_router)

