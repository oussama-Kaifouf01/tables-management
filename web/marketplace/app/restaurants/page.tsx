import type { Metadata } from 'next'
import { RestaurantDiscovery } from '@/components/RestaurantDiscovery'
export const metadata:Metadata={title:'Discover restaurants',description:'Find restaurants near you, reserve a table, or order directly.'}
export default function RestaurantsPage(){return <RestaurantDiscovery/>}
