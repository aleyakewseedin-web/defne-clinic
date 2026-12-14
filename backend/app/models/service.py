from sqlalchemy import Column, Integer, String, Boolean, Table, ForeignKey
from sqlalchemy.orm import relationship
from app.core.database import Base

# Many-to-Many junction table between Staff and Service (Diagram 5: Staff * -- * Service)
staff_services = Table(
    "staff_services",
    Base.metadata,
    Column("staff_id", Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("service_id", Integer, ForeignKey("services.id", ondelete="CASCADE"), primary_key=True),
)


class Service(Base):
    __tablename__ = "services"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(150), unique=True, index=True, nullable=False)
    duration_minutes = Column(Integer, nullable=False)
    active = Column(Boolean, default=True, nullable=False)

    staff_members = relationship("Staff", secondary=staff_services, back_populates="services")
    bookings = relationship("Booking", back_populates="service")
